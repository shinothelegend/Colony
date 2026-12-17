#![cfg(test)]
extern crate std;

mod batch;
mod envelopes;
mod money;
mod passkey;
mod registry;
mod streams;

use base64::Engine as _;
use ed25519_dalek::Signer as _;
use sha2::Digest as _;
use soroban_sdk::testutils::{Address as _, Ledger as _};
use soroban_sdk::token::{StellarAssetClient, TokenClient};
use soroban_sdk::{vec, Address, Bytes, BytesN, Env, String};
use std::format;

use crate::{Action, Colony, ColonyClient, Error, PasskeySig, Signature, Signer, TransferArgs};

/// 2026-12-17T00:00:00Z
pub const START: u64 = 1_797_465_600;
pub const XLM: i128 = 10_000_000;
pub const RP_ID: &str = "localhost";

pub struct T {
    pub env: Env,
    pub id: Address,
    pub colony: ColonyClient<'static>,
    pub admin: Address,
    pub relayer: Address,
    pub xlm: Address,
    pub usdc: Address,
    /// A funded outside account that deposits into the colony.
    pub funder: Address,
}

pub fn rp_hash(env: &Env, rp: &str) -> BytesN<32> {
    BytesN::from_array(env, &sha2::Sha256::digest(rp.as_bytes()).into())
}

pub fn setup() -> T {
    setup_with_quota(100)
}

pub fn setup_with_quota(quota: u32) -> T {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.timestamp = START;
        l.sequence_number = 1_000;
    });
    let admin = Address::generate(&env);
    let relayer = Address::generate(&env);
    let xlm = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let usdc = env
        .register_stellar_asset_contract_v2(admin.clone())
        .address();
    let rp = rp_hash(&env, RP_ID);
    let id = env.register(
        Colony,
        (
            admin.clone(),
            relayer.clone(),
            vec![&env, xlm.clone(), usdc.clone()],
            quota,
            vec![&env, rp],
        ),
    );
    let colony = ColonyClient::new(&env, &id);
    let funder = Address::generate(&env);
    StellarAssetClient::new(&env, &xlm).mint(&funder, &(1_000_000 * XLM));
    StellarAssetClient::new(&env, &usdc).mint(&funder, &(1_000_000 * XLM));
    T {
        env,
        id,
        colony,
        admin,
        relayer,
        xlm,
        usdc,
        funder,
    }
}

impl T {
    pub fn token(&self, asset: &Address) -> TokenClient<'static> {
        TokenClient::new(&self.env, asset)
    }

    /// Moves ledger time forward without moving the sequence much (keeps test entries live).
    pub fn advance(&self, seconds: u64) {
        self.env.ledger().with_mut(|l| {
            l.timestamp += seconds;
            l.sequence_number += 1;
        });
    }

    pub fn set_time(&self, ts: u64) {
        self.env.ledger().with_mut(|l| {
            l.timestamp = ts;
            l.sequence_number += 1;
        });
    }

    pub fn join_ed(&self, seed: u8) -> Member {
        let key = ed25519_dalek::SigningKey::from_bytes(&[seed; 32]);
        let signer = Signer::Ed25519(BytesN::from_array(
            &self.env,
            &key.verifying_key().to_bytes(),
        ));
        let id = self.colony.join(&self.relayer, &signer);
        Member {
            id,
            key: Key::Ed(key),
        }
    }

    pub fn join_passkey(&self, seed: u8) -> Member {
        let key = p256::ecdsa::SigningKey::from_bytes(&[seed; 32].into()).unwrap();
        let point = key.verifying_key().to_encoded_point(false);
        let pk: [u8; 65] = point.as_bytes().try_into().unwrap();
        let id = self.colony.join(
            &self.relayer,
            &Signer::Passkey(BytesN::from_array(&self.env, &pk)),
        );
        Member {
            id,
            key: Key::Passkey(key),
        }
    }

    pub fn deposit(&self, m: &Member, asset: &Address, amount: i128) {
        self.colony.deposit(&self.funder, &m.id, asset, &amount);
    }

    pub fn valid_until(&self) -> u32 {
        self.env.ledger().sequence() + 100
    }

    /// Signs `action` as `signer` for `account` and submits it through the relayer.
    pub fn exec_for(
        &self,
        signer: &Member,
        account: u64,
        action: Action,
    ) -> Result<u64, Result<Error, soroban_sdk::InvokeError>> {
        let nonce = self.colony.member(&signer.id).nonce;
        let vu = self.valid_until();
        let sig = signer.sign(self, account, nonce, vu, &action);
        flatten(self.colony.try_execute(
            &self.relayer,
            &signer.id,
            &account,
            &nonce,
            &vu,
            &action,
            &sig,
        ))
    }

    pub fn exec(
        &self,
        m: &Member,
        action: Action,
    ) -> Result<u64, Result<Error, soroban_sdk::InvokeError>> {
        self.exec_for(m, m.id, action)
    }

    pub fn transfer(&self, from: &Member, to: &Member, asset: &Address, amount: i128) -> Action {
        let _ = (from, self);
        Action::Transfer(TransferArgs {
            to: to.id,
            asset: asset.clone(),
            amount,
            memo: String::from_str(&self.env, "rent"),
        })
    }

    /// Everything the colony owes in `asset`: main balances + envelope balances + unpaid escrow.
    pub fn owed(&self, asset: &Address, members: &[&Member]) -> i128 {
        let mut total = 0;
        for m in members {
            total += self.colony.balance(&m.id, asset);
            for e in self.colony.envelopes(&m.id).iter() {
                if &e.asset == asset {
                    total += e.balance;
                }
            }
            let (outs, _) = self.colony.streams_of(&m.id);
            for s in outs.iter() {
                let v = self.colony.stream(&s);
                if &v.stream.asset == asset {
                    total += v.stream.escrow - v.stream.paid;
                }
            }
        }
        total
    }
}

pub fn flatten<T, E>(
    r: Result<Result<T, E>, Result<Error, soroban_sdk::InvokeError>>,
) -> Result<T, Result<Error, soroban_sdk::InvokeError>> {
    match r {
        Ok(Ok(v)) => Ok(v),
        Ok(Err(_)) => panic!("conversion error"),
        Err(e) => Err(e),
    }
}

pub fn err(e: Error) -> Result<u64, Result<Error, soroban_sdk::InvokeError>> {
    Err(Ok(e))
}

pub enum Key {
    Ed(ed25519_dalek::SigningKey),
    Passkey(p256::ecdsa::SigningKey),
}

pub struct Member {
    pub id: u64,
    pub key: Key,
}

pub struct PasskeyOpts<'a> {
    pub rp: &'a str,
    pub flags: u8,
    pub ty: &'a str,
}

pub const PASSKEY_OK: PasskeyOpts<'static> = PasskeyOpts {
    rp: RP_ID,
    flags: 0x05, // UP | UV
    ty: "webauthn.get",
};

impl Member {
    pub fn sign(&self, t: &T, account: u64, nonce: u64, vu: u32, action: &Action) -> Signature {
        let hash = t
            .colony
            .intent_hash(&self.id, &account, &nonce, &vu, action);
        self.sign_hash(&t.env, &hash.to_array(), &PASSKEY_OK)
    }

    pub fn sign_hash(&self, env: &Env, hash: &[u8; 32], o: &PasskeyOpts) -> Signature {
        match &self.key {
            Key::Ed(k) => Signature::Ed25519(BytesN::from_array(env, &k.sign(hash).to_bytes())),
            Key::Passkey(k) => {
                let mut ad = std::vec::Vec::new();
                ad.extend_from_slice(&sha2::Sha256::digest(o.rp.as_bytes()));
                ad.push(o.flags);
                ad.extend_from_slice(&[0, 0, 0, 1]);
                let challenge = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(hash);
                let cd = format!(
                    "{{\"type\":\"{}\",\"challenge\":\"{}\",\"origin\":\"http://localhost:5173\",\"crossOrigin\":false}}",
                    o.ty, challenge
                );
                let mut msg = ad.clone();
                msg.extend_from_slice(&sha2::Sha256::digest(cd.as_bytes()));
                let sig: p256::ecdsa::Signature = k.sign(&msg);
                let sig = sig.normalize_s().unwrap_or(sig);
                let raw: [u8; 64] = sig.to_bytes().into();
                Signature::Passkey(PasskeySig {
                    authenticator_data: Bytes::from_slice(env, &ad),
                    client_data_json: Bytes::from_slice(env, cd.as_bytes()),
                    signature: BytesN::from_array(env, &raw),
                })
            }
        }
    }
}
