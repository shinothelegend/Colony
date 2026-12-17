//! Storage layout. Every member-scoped key starts with the member's `u64` id. No key ever holds a
//! `MuxedAddress`: the host rejects muxed addresses in storage keys (CAP-84), and the W-address is
//! derived from (this contract, id) whenever it is needed.
use soroban_sdk::{contracttype, Address, BytesN, Env, IntoVal, Val, Vec};

use crate::error::Error;
use crate::types::{Envelope, Member, Stream};

/// ~5 s ledgers.
pub const LEDGERS_PER_DAY: u32 = 17_280;
/// Rent policy: once an entry has under a week left, extend it to 30 days. Extending to the
/// network maximum on every write made a join cost ~0.8 XLM and the first call after an upgrade
/// hundreds (it extends the contract code too). Entries that lapse are archived and restored
/// automatically the next time a transaction touches them (Protocol 23+).
const BUMP_THRESHOLD: u32 = 7 * LEDGERS_PER_DAY;
const EXTEND_TO: u32 = 30 * LEDGERS_PER_DAY;
/// Temporary quota counters only need to outlive their day.
const QUOTA_TTL: u32 = 2 * LEDGERS_PER_DAY;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    // instance
    Admin,
    NextMember,
    NextStream,
    Quota,
    Assets,
    Relayer(Address),
    RpHash(BytesN<32>),
    Liability(Address),
    // persistent
    Member(u64),
    SignerIdx(BytesN<32>),
    Balance(u64, Address),
    Envelope(u64, u32),
    Stream(u64),
    StreamsIn(u64),
    StreamsOut(u64),
    Credited(BytesN<32>),
    // temporary
    Usage(u64, u64),
}

pub fn bump_instance(env: &Env) {
    env.storage()
        .instance()
        .extend_ttl(BUMP_THRESHOLD, EXTEND_TO);
}

fn put<V: IntoVal<Env, Val>>(env: &Env, key: &DataKey, val: &V) {
    let p = env.storage().persistent();
    p.set(key, val);
    p.extend_ttl(key, BUMP_THRESHOLD, EXTEND_TO);
}

// ---- instance ----

pub fn admin(env: &Env) -> Address {
    // Set in the constructor, so always present.
    env.storage()
        .instance()
        .get(&DataKey::Admin)
        .unwrap_or_else(|| env.current_contract_address())
}

pub fn set_admin(env: &Env, admin: &Address) {
    env.storage().instance().set(&DataKey::Admin, admin);
}

pub fn next_id(env: &Env, key: &DataKey) -> Result<u64, Error> {
    let id: u64 = env.storage().instance().get(key).unwrap_or(1);
    let next = id.checked_add(1).ok_or(Error::Overflow)?;
    env.storage().instance().set(key, &next);
    Ok(id)
}

/// How many ids have been handed out under `key` (ids start at 1).
pub fn issued(env: &Env, key: &DataKey) -> u64 {
    let next: u64 = env.storage().instance().get(key).unwrap_or(1);
    next - 1
}

pub fn quota(env: &Env) -> u32 {
    env.storage().instance().get(&DataKey::Quota).unwrap_or(0)
}

pub fn set_quota(env: &Env, q: u32) {
    env.storage().instance().set(&DataKey::Quota, &q);
}

pub fn assets(env: &Env) -> Vec<Address> {
    env.storage()
        .instance()
        .get(&DataKey::Assets)
        .unwrap_or_else(|| Vec::new(env))
}

pub fn set_assets(env: &Env, assets: &Vec<Address>) {
    env.storage().instance().set(&DataKey::Assets, assets);
}

pub fn require_asset(env: &Env, asset: &Address) -> Result<(), Error> {
    if assets(env).contains(asset) {
        Ok(())
    } else {
        Err(Error::AssetNotSupported)
    }
}

pub fn is_relayer(env: &Env, who: &Address) -> bool {
    env.storage()
        .instance()
        .get(&DataKey::Relayer(who.clone()))
        .unwrap_or(false)
}

pub fn set_relayer(env: &Env, who: &Address, on: bool) {
    let key = DataKey::Relayer(who.clone());
    if on {
        env.storage().instance().set(&key, &true);
    } else {
        env.storage().instance().remove(&key);
    }
}

pub fn rp_allowed(env: &Env, hash: &BytesN<32>) -> bool {
    env.storage()
        .instance()
        .get(&DataKey::RpHash(hash.clone()))
        .unwrap_or(false)
}

pub fn set_rp(env: &Env, hash: &BytesN<32>, on: bool) {
    let key = DataKey::RpHash(hash.clone());
    if on {
        env.storage().instance().set(&key, &true);
    } else {
        env.storage().instance().remove(&key);
    }
}

pub fn liability(env: &Env, asset: &Address) -> i128 {
    env.storage()
        .instance()
        .get(&DataKey::Liability(asset.clone()))
        .unwrap_or(0)
}

/// Adjusts the colony's total obligations in `asset` (member balances + envelopes + escrow).
/// Only deposits, external credits and payouts change it; internal moves do not.
pub fn add_liability(env: &Env, asset: &Address, delta: i128) -> Result<(), Error> {
    let next = liability(env, asset)
        .checked_add(delta)
        .ok_or(Error::Overflow)?;
    if next < 0 {
        return Err(Error::Overflow);
    }
    env.storage()
        .instance()
        .set(&DataKey::Liability(asset.clone()), &next);
    Ok(())
}

// ---- members ----

pub fn member(env: &Env, id: u64) -> Result<Member, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Member(id))
        .ok_or(Error::MemberNotFound)
}

pub fn has_member(env: &Env, id: u64) -> bool {
    env.storage().persistent().has(&DataKey::Member(id))
}

pub fn save_member(env: &Env, m: &Member) {
    put(env, &DataKey::Member(m.id), m);
}

pub fn signer_owner(env: &Env, key: &BytesN<32>) -> Option<u64> {
    env.storage()
        .persistent()
        .get(&DataKey::SignerIdx(key.clone()))
}

pub fn set_signer_owner(env: &Env, key: &BytesN<32>, id: u64) {
    put(env, &DataKey::SignerIdx(key.clone()), &id);
}

pub fn clear_signer_owner(env: &Env, key: &BytesN<32>) {
    env.storage()
        .persistent()
        .remove(&DataKey::SignerIdx(key.clone()));
}

// ---- balances ----

pub fn balance(env: &Env, id: u64, asset: &Address) -> i128 {
    env.storage()
        .persistent()
        .get(&DataKey::Balance(id, asset.clone()))
        .unwrap_or(0)
}

pub fn credit(env: &Env, id: u64, asset: &Address, amount: i128) -> Result<i128, Error> {
    let next = balance(env, id, asset)
        .checked_add(amount)
        .ok_or(Error::Overflow)?;
    put(env, &DataKey::Balance(id, asset.clone()), &next);
    Ok(next)
}

pub fn debit(env: &Env, id: u64, asset: &Address, amount: i128) -> Result<i128, Error> {
    let cur = balance(env, id, asset);
    if cur < amount {
        return Err(Error::InsufficientBalance);
    }
    let next = cur - amount;
    put(env, &DataKey::Balance(id, asset.clone()), &next);
    Ok(next)
}

// ---- envelopes ----

pub fn envelope(env: &Env, member: u64, id: u32) -> Result<Envelope, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Envelope(member, id))
        .ok_or(Error::EnvelopeNotFound)
}

pub fn save_envelope(env: &Env, member: u64, e: &Envelope) {
    put(env, &DataKey::Envelope(member, e.id), e);
}

// ---- streams ----

pub fn stream(env: &Env, id: u64) -> Result<Stream, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Stream(id))
        .ok_or(Error::StreamNotFound)
}

pub fn save_stream(env: &Env, s: &Stream) {
    put(env, &DataKey::Stream(s.id), s);
}

pub fn stream_list(env: &Env, key: &DataKey) -> Vec<u64> {
    env.storage()
        .persistent()
        .get(key)
        .unwrap_or_else(|| Vec::new(env))
}

pub fn save_stream_list(env: &Env, key: &DataKey, list: &Vec<u64>) {
    put(env, key, list);
}

pub fn remove_from_list(env: &Env, key: &DataKey, id: u64) {
    let mut list = stream_list(env, key);
    if let Some(i) = list.first_index_of(id) {
        list.remove(i);
        save_stream_list(env, key, &list);
    }
}

// ---- external credits ----

pub fn credited(env: &Env, tx_ref: &BytesN<32>) -> bool {
    env.storage()
        .persistent()
        .has(&DataKey::Credited(tx_ref.clone()))
}

pub fn mark_credited(env: &Env, tx_ref: &BytesN<32>) {
    put(env, &DataKey::Credited(tx_ref.clone()), &true);
}

// ---- sponsor quota ----

/// Counts one sponsored action for `member` today; fails once the daily quota is used up.
pub fn charge_quota(env: &Env, member: u64) -> Result<(), Error> {
    let day = env.ledger().timestamp() / 86_400;
    let key = DataKey::Usage(member, day);
    let tmp = env.storage().temporary();
    let used: u32 = tmp.get(&key).unwrap_or(0);
    if used >= quota(env) {
        return Err(Error::QuotaExceeded);
    }
    tmp.set(&key, &(used + 1));
    tmp.extend_ttl(&key, QUOTA_TTL / 2, QUOTA_TTL);
    Ok(())
}

pub fn usage(env: &Env, member: u64) -> u32 {
    let day = env.ledger().timestamp() / 86_400;
    env.storage()
        .temporary()
        .get(&DataKey::Usage(member, day))
        .unwrap_or(0)
}
