//! Member authorization. Members have no Stellar account; they sign an `Intent` with an Ed25519
//! key or a WebAuthn passkey, and the colony verifies it. A relayer submits the transaction and
//! pays the fee.
use soroban_sdk::{xdr::ToXdr, Bytes, BytesN, Env};

use crate::codec::{b64url_32, contains};
use crate::error::Error;
use crate::storage;
use crate::types::{Action, Intent, PasskeySig, Signature, Signer};

/// Largest clientDataJSON accepted. Browsers send ~150-250 bytes.
const MAX_CLIENT_DATA: usize = 1024;
const AUTH_DATA_MIN: u32 = 37;
const FLAG_USER_PRESENT: u8 = 0x01;
const TYPE_GET: &[u8] = b"\"type\":\"webauthn.get\"";
const CHALLENGE_KEY: &[u8] = b"\"challenge\":\"";

pub fn intent_hash(
    env: &Env,
    signer: u64,
    account: u64,
    nonce: u64,
    valid_until: u32,
    action: &Action,
) -> BytesN<32> {
    let intent = Intent {
        network_id: env.ledger().network_id(),
        colony: env.current_contract_address(),
        signer,
        account,
        nonce,
        valid_until,
        action: action.clone(),
    };
    env.crypto().sha256(&intent.to_xdr(env)).to_bytes()
}

/// Index key for a signer, so a passkey can find its member id again.
pub fn signer_key(env: &Env, signer: &Signer) -> BytesN<32> {
    env.crypto().sha256(&signer.clone().to_xdr(env)).to_bytes()
}

pub fn signer_kind(signer: &Signer) -> u32 {
    match signer {
        Signer::Ed25519(_) => 0,
        Signer::Passkey(_) => 1,
    }
}

pub fn validate_signer(signer: &Signer) -> Result<(), Error> {
    match signer {
        Signer::Ed25519(_) => Ok(()),
        // Uncompressed SEC1 point; the host checks it is on the curve when verifying.
        Signer::Passkey(pk) => {
            if pk.get(0) == Some(0x04) {
                Ok(())
            } else {
                Err(Error::InvalidSigner)
            }
        }
    }
}

/// Verifies `sig` over `hash` for `signer`. A bad Ed25519 or P-256 signature traps in the host.
pub fn verify(env: &Env, signer: &Signer, hash: &BytesN<32>, sig: &Signature) -> Result<(), Error> {
    match (signer, sig) {
        (Signer::Ed25519(pk), Signature::Ed25519(s)) => {
            let msg: Bytes = hash.clone().into();
            env.crypto().ed25519_verify(pk, &msg, s);
            Ok(())
        }
        (Signer::Passkey(pk), Signature::Passkey(s)) => verify_passkey(env, pk, hash, s),
        _ => Err(Error::NotAuthorized),
    }
}

/// WebAuthn assertion check:
/// - authenticatorData: rpIdHash is an allowed relying party, user-present flag set;
/// - clientDataJSON: type is webauthn.get and challenge == base64url(intent hash);
/// - P-256 signature over authenticatorData || sha256(clientDataJSON).
fn verify_passkey(
    env: &Env,
    pk: &BytesN<65>,
    hash: &BytesN<32>,
    s: &PasskeySig,
) -> Result<(), Error> {
    let ad = &s.authenticator_data;
    if ad.len() < AUTH_DATA_MIN {
        return Err(Error::InvalidPasskey);
    }
    let rp: BytesN<32> = ad
        .slice(0..32)
        .try_into()
        .map_err(|_| Error::InvalidPasskey)?;
    if !storage::rp_allowed(env, &rp) {
        return Err(Error::InvalidPasskey);
    }
    let flags = ad.get(32).ok_or(Error::InvalidPasskey)?;
    if flags & FLAG_USER_PRESENT == 0 {
        return Err(Error::InvalidPasskey);
    }

    let cd = &s.client_data_json;
    let len = cd.len() as usize;
    if len == 0 || len > MAX_CLIENT_DATA {
        return Err(Error::InvalidPasskey);
    }
    let mut buf = [0u8; MAX_CLIENT_DATA];
    cd.copy_into_slice(&mut buf[..len]);
    let json = &buf[..len];
    if !contains(json, TYPE_GET) {
        return Err(Error::InvalidPasskey);
    }
    let mut expected = [0u8; 13 + 43 + 1];
    expected[..13].copy_from_slice(CHALLENGE_KEY);
    expected[13..56].copy_from_slice(&b64url_32(&hash.to_array()));
    expected[56] = b'"';
    if !contains(json, &expected) {
        return Err(Error::InvalidPasskey);
    }

    let mut msg = ad.clone();
    msg.append(&env.crypto().sha256(cd).to_bytes().into());
    let digest = env.crypto().sha256(&msg);
    env.crypto().secp256r1_verify(pk, &digest, &s.signature);
    Ok(())
}
