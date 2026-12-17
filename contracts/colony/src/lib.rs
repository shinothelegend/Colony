//! Colony: a neobank core in one Soroban contract.
//!
//! Every customer is a `u64` member id on this single contract. Off-chain, a member is presented as
//! the CAP-84 muxed contract address `W...` = (this contract, id): wallets and exchanges can pay it
//! directly, and SAC transfer events carry the id as `to_muxed_id`.
//!
//! Members have no Stellar account. They sign intents with a passkey (WebAuthn P-256) or an Ed25519
//! key; a sponsor relayer submits them and pays the fee, within an on-chain daily quota.
//!
//! Storage is keyed by member id, never by a muxed address: the host rejects muxed addresses in
//! storage keys (CAP-84).
#![no_std]

mod auth;
mod codec;
mod error;
mod events;
mod ops;
mod storage;
mod streams;

#[cfg(test)]
mod test;

pub use error::Error;
pub use types::*;
pub mod types;

use soroban_sdk::{
    address_payload::AddressPayload, contract, contractimpl, token, Address, BytesN, Env, Map,
    MuxedAddress, String, Vec,
};

use events::{Deposited, ExternalCredited, MemberJoined};
use storage::DataKey;

#[contract]
pub struct Colony;

fn require_admin(env: &Env) -> Address {
    let admin = storage::admin(env);
    admin.require_auth();
    admin
}

fn positive(amount: i128) -> Result<(), Error> {
    if amount > 0 {
        Ok(())
    } else {
        Err(Error::InvalidAmount)
    }
}

/// This contract's W-strkey for `member_id`, as raw ASCII.
fn w_strkey(env: &Env, member_id: u64) -> Result<[u8; codec::W_STRKEY_LEN], Error> {
    match env.current_contract_address().to_payload() {
        Some(AddressPayload::ContractIdHash(id)) => {
            Ok(codec::muxed_contract_strkey(&id.to_array(), member_id))
        }
        _ => Err(Error::ContractIdUnavailable),
    }
}

pub const MAX_BATCH_JOIN: u32 = 50;
pub const MAX_BATCH_DEPOSIT: u32 = 20;
pub const MAX_BATCH_EXECUTE: u32 = 20;

fn require_sponsor(env: &Env, sponsor: &Address) -> Result<(), Error> {
    sponsor.require_auth();
    if !storage::is_relayer(env, sponsor) {
        return Err(Error::NotRelayer);
    }
    storage::bump_instance(env);
    Ok(())
}

fn join_one(env: &Env, sponsor: &Address, signer: Signer) -> Result<u64, Error> {
    auth::validate_signer(&signer)?;
    let key = auth::signer_key(env, &signer);
    if storage::signer_owner(env, &key).is_some() {
        return Err(Error::SignerTaken);
    }
    let id = storage::next_id(env, &DataKey::NextMember)?;
    let kind = auth::signer_kind(&signer);
    storage::save_member(
        env,
        &Member {
            id,
            signer,
            guardian: None,
            nonce: 0,
            joined_at: env.ledger().timestamp(),
            joined_ledger: env.ledger().sequence(),
            sponsor: sponsor.clone(),
            envelope_count: 0,
        },
    );
    storage::set_signer_owner(env, &key, id);
    MemberJoined {
        member_id: id,
        sponsor: sponsor.clone(),
        signer_kind: kind,
    }
    .publish(env);
    Ok(id)
}

/// Caller has checked `from`'s auth and that `asset` is supported.
fn deposit_one(
    env: &Env,
    from: &Address,
    member_id: u64,
    asset: &Address,
    amount: i128,
) -> Result<(), Error> {
    positive(amount)?;
    if !storage::has_member(env, member_id) {
        return Err(Error::MemberNotFound);
    }
    let w = w_strkey(env, member_id)?;
    let to = MuxedAddress::from_string(&String::from_bytes(env, &w));
    token::TokenClient::new(env, asset).transfer(from, &to, &amount);
    storage::credit(env, member_id, asset, amount)?;
    storage::add_liability(env, asset, amount)?;
    Deposited {
        member_id,
        asset: asset.clone(),
        from: from.clone(),
        amount,
    }
    .publish(env);
    Ok(())
}

/// Caller has checked the relayer's auth. `sponsored`: the relayer is a registered sponsor, so the
/// action counts against the signer's daily quota.
fn execute_one(env: &Env, sponsored: bool, i: SignedIntent) -> Result<u64, Error> {
    if env.ledger().sequence() > i.valid_until {
        return Err(Error::IntentExpired);
    }
    let mut m = storage::member(env, i.signer)?;
    if m.nonce != i.nonce {
        return Err(Error::BadNonce);
    }
    let hash = auth::intent_hash(env, i.signer, i.account, i.nonce, i.valid_until, &i.action);
    auth::verify(env, &m.signer, &hash, &i.signature)?;
    m.nonce = m.nonce.checked_add(1).ok_or(Error::Overflow)?;
    storage::save_member(env, &m);

    if i.account != i.signer {
        let ward = storage::member(env, i.account)?;
        if ward.guardian != Some(i.signer) {
            return Err(Error::NotGuardian);
        }
        if ops::owner_only(&i.action) {
            return Err(Error::NotAuthorized);
        }
    }
    if sponsored {
        storage::charge_quota(env, i.signer)?;
    }
    ops::dispatch(env, i.account, i.action)
}

#[contractimpl]
impl Colony {
    /// `relayer` is the first sponsor. `rp_id_hashes` are sha256(rpId) of the WebAuthn relying
    /// parties (site domains) whose passkeys are accepted.
    pub fn __constructor(
        env: Env,
        admin: Address,
        relayer: Address,
        assets: Vec<Address>,
        quota_per_day: u32,
        rp_id_hashes: Vec<BytesN<32>>,
    ) {
        storage::set_admin(&env, &admin);
        storage::set_relayer(&env, &relayer, true);
        storage::set_assets(&env, &assets);
        storage::set_quota(&env, quota_per_day);
        for h in rp_id_hashes.iter() {
            storage::set_rp(&env, &h, true);
        }
        storage::bump_instance(&env);
    }

    // ------------------------------------------------------------------ admin

    pub fn set_relayer(env: Env, relayer: Address, enabled: bool) {
        require_admin(&env);
        storage::set_relayer(&env, &relayer, enabled);
    }

    pub fn add_asset(env: Env, asset: Address) {
        require_admin(&env);
        let mut list = storage::assets(&env);
        if !list.contains(&asset) {
            list.push_back(asset);
            storage::set_assets(&env, &list);
        }
    }

    pub fn set_quota(env: Env, quota_per_day: u32) {
        require_admin(&env);
        storage::set_quota(&env, quota_per_day);
    }

    pub fn set_rp(env: Env, rp_id_hash: BytesN<32>, enabled: bool) {
        require_admin(&env);
        storage::set_rp(&env, &rp_id_hash, enabled);
    }

    pub fn set_admin(env: Env, new_admin: Address) {
        require_admin(&env);
        storage::set_admin(&env, &new_admin);
    }

    /// Upgrades the code in place, so the colony keeps one contract id for its whole life.
    pub fn upgrade(env: Env, wasm_hash: BytesN<32>) {
        require_admin(&env);
        env.deployer()
            .update_current_contract(soroban_sdk::ContractExecutable::Wasm(wasm_hash));
    }

    // ------------------------------------------------------------------ members

    /// Registers a new member with `signer` and returns their id. Only a sponsor relayer may call
    /// it, so the new member pays nothing and needs no Stellar account.
    pub fn join(env: Env, sponsor: Address, signer: Signer) -> Result<u64, Error> {
        require_sponsor(&env, &sponsor)?;
        join_one(&env, &sponsor, signer)
    }

    /// `join` for up to MAX_BATCH_JOIN members in one transaction: each still gets its own id and
    /// `member_joined` event. Used by the seeder and by a busy relayer.
    pub fn join_batch(env: Env, sponsor: Address, signers: Vec<Signer>) -> Result<Vec<u64>, Error> {
        require_sponsor(&env, &sponsor)?;
        if signers.is_empty() || signers.len() > MAX_BATCH_JOIN {
            return Err(Error::BatchSize);
        }
        let mut ids = Vec::new(&env);
        for signer in signers.iter() {
            ids.push_back(join_one(&env, &sponsor, signer)?);
        }
        Ok(ids)
    }

    /// Moves `amount` of `asset` from `from` into the colony, credited to `member_id`. The SAC
    /// transfer goes to the member's W-address, so its event carries `to_muxed_id = member_id`.
    pub fn deposit(
        env: Env,
        from: Address,
        member_id: u64,
        asset: Address,
        amount: i128,
    ) -> Result<(), Error> {
        from.require_auth();
        storage::require_asset(&env, &asset)?;
        storage::bump_instance(&env);
        deposit_one(&env, &from, member_id, &asset, amount)
    }

    /// `deposit` to up to MAX_BATCH_DEPOSIT members: one SAC transfer to each member's W-address.
    pub fn deposit_batch(
        env: Env,
        from: Address,
        asset: Address,
        items: Vec<DepositItem>,
    ) -> Result<(), Error> {
        from.require_auth();
        storage::require_asset(&env, &asset)?;
        if items.is_empty() || items.len() > MAX_BATCH_DEPOSIT {
            return Err(Error::BatchSize);
        }
        storage::bump_instance(&env);
        for item in items.iter() {
            deposit_one(&env, &from, item.member_id, &asset, item.amount)?;
        }
        Ok(())
    }

    /// Credits a payment someone sent straight to a member's W-address (a plain SAC transfer runs
    /// no colony code). The operator attests it from the indexed `to_muxed_id` event, identified by
    /// `tx_ref`. The colony never credits more than it actually holds, and each `tx_ref` once.
    pub fn credit_external(
        env: Env,
        member_id: u64,
        asset: Address,
        amount: i128,
        tx_ref: BytesN<32>,
    ) -> Result<(), Error> {
        require_admin(&env);
        positive(amount)?;
        storage::require_asset(&env, &asset)?;
        if !storage::has_member(&env, member_id) {
            return Err(Error::MemberNotFound);
        }
        if storage::credited(&env, &tx_ref) {
            return Err(Error::AlreadyCredited);
        }
        let held = token::TokenClient::new(&env, &asset).balance(&env.current_contract_address());
        let owed = storage::liability(&env, &asset)
            .checked_add(amount)
            .ok_or(Error::Overflow)?;
        if owed > held {
            return Err(Error::Undercollateralized);
        }
        storage::bump_instance(&env);
        storage::mark_credited(&env, &tx_ref);
        storage::credit(&env, member_id, &asset, amount)?;
        storage::add_liability(&env, &asset, amount)?;
        ExternalCredited {
            member_id,
            asset,
            amount,
            tx_ref,
        }
        .publish(&env);
        Ok(())
    }

    /// Runs a signed member action. `signer` signed the intent; `account` is the member acted on
    /// (the signer itself, or a ward whose guardian is the signer). Anyone may submit it; when the
    /// submitter is a sponsor relayer the action counts against the signer's daily quota.
    #[allow(clippy::too_many_arguments)]
    pub fn execute(
        env: Env,
        relayer: Address,
        signer: u64,
        account: u64,
        nonce: u64,
        valid_until: u32,
        action: Action,
        signature: Signature,
    ) -> Result<u64, Error> {
        relayer.require_auth();
        let sponsored = storage::is_relayer(&env, &relayer);
        storage::bump_instance(&env);
        execute_one(
            &env,
            sponsored,
            SignedIntent {
                signer,
                account,
                nonce,
                valid_until,
                action,
                signature,
            },
        )
    }

    /// Up to MAX_BATCH_EXECUTE signed intents, from any members, in one transaction. All succeed or
    /// none do; the relayer simulates first and drops intents that would fail.
    pub fn execute_batch(
        env: Env,
        relayer: Address,
        intents: Vec<SignedIntent>,
    ) -> Result<Vec<u64>, Error> {
        relayer.require_auth();
        if intents.is_empty() || intents.len() > MAX_BATCH_EXECUTE {
            return Err(Error::BatchSize);
        }
        let sponsored = storage::is_relayer(&env, &relayer);
        storage::bump_instance(&env);
        let mut out = Vec::new(&env);
        for intent in intents.iter() {
            out.push_back(execute_one(&env, sponsored, intent)?);
        }
        Ok(out)
    }

    /// Pays a stream's accrued amount to its recipient. Anyone may call it.
    pub fn tick(env: Env, stream_id: u64) -> Result<i128, Error> {
        let mut s = storage::stream(&env, stream_id)?;
        streams::settle(&env, &mut s)
    }

    // ------------------------------------------------------------------ views

    /// The hash a member signs for `execute`. Clients may simulate this instead of encoding the
    /// intent themselves.
    pub fn intent_hash(
        env: Env,
        signer: u64,
        account: u64,
        nonce: u64,
        valid_until: u32,
        action: Action,
    ) -> BytesN<32> {
        auth::intent_hash(&env, signer, account, nonce, valid_until, &action)
    }

    pub fn member(env: Env, member_id: u64) -> Result<Member, Error> {
        storage::member(&env, member_id)
    }

    /// The member registered with `signer`, if any (lets a passkey find its account again).
    pub fn member_of(env: Env, signer: Signer) -> Option<u64> {
        storage::signer_owner(&env, &auth::signer_key(&env, &signer))
    }

    /// The member's deposit address: this contract as a CAP-84 muxed address (`W...`).
    pub fn w_address(env: Env, member_id: u64) -> Result<String, Error> {
        if !storage::has_member(&env, member_id) {
            return Err(Error::MemberNotFound);
        }
        Ok(String::from_bytes(&env, &w_strkey(&env, member_id)?))
    }

    pub fn balance(env: Env, member_id: u64, asset: Address) -> i128 {
        storage::balance(&env, member_id, &asset)
    }

    /// Main balances for every supported asset.
    pub fn balances(env: Env, member_id: u64) -> Map<Address, i128> {
        let mut out = Map::new(&env);
        for a in storage::assets(&env).iter() {
            out.set(a.clone(), storage::balance(&env, member_id, &a));
        }
        out
    }

    pub fn envelopes(env: Env, member_id: u64) -> Result<Vec<Envelope>, Error> {
        let m = storage::member(&env, member_id)?;
        let mut out = Vec::new(&env);
        for i in 0..m.envelope_count {
            out.push_back(storage::envelope(&env, member_id, i)?);
        }
        Ok(out)
    }

    pub fn stream(env: Env, stream_id: u64) -> Result<StreamView, Error> {
        let s = storage::stream(&env, stream_id)?;
        let now = env.ledger().timestamp();
        let accrued = if s.status == StreamStatus::Active {
            streams::accrued(&s, now)?
        } else {
            s.paid
        };
        Ok(StreamView {
            claimable: accrued - s.paid,
            accrued,
            now,
            stream: s,
        })
    }

    /// Active stream ids: (paying out, paying in).
    pub fn streams_of(env: Env, member_id: u64) -> Result<(Vec<u64>, Vec<u64>), Error> {
        Ok((
            streams::purge_finished(
                &env,
                &storage::stream_list(&env, &DataKey::StreamsOut(member_id)),
            )?,
            streams::purge_finished(
                &env,
                &storage::stream_list(&env, &DataKey::StreamsIn(member_id)),
            )?,
        ))
    }

    /// Sponsored actions used today and the daily quota.
    pub fn quota_of(env: Env, member_id: u64) -> (u32, u32) {
        (storage::usage(&env, member_id), storage::quota(&env))
    }

    pub fn stats(env: Env) -> Stats {
        let assets = storage::assets(&env);
        let mut liabilities = Vec::new(&env);
        for a in assets.iter() {
            liabilities.push_back(storage::liability(&env, &a));
        }
        Stats {
            members: storage::issued(&env, &DataKey::NextMember),
            streams: storage::issued(&env, &DataKey::NextStream),
            assets,
            liabilities,
        }
    }

    pub fn is_relayer(env: Env, who: Address) -> bool {
        storage::is_relayer(&env, &who)
    }

    pub fn admin(env: Env) -> Address {
        storage::admin(&env)
    }
}
