//! Signed member actions, run by `execute` after the intent signature checks out.
use soroban_sdk::{token, Address, Env, String};

use crate::auth;
use crate::codec::month_index;
use crate::error::Error;
use crate::events::{
    EnvelopeCapSet, EnvelopeCreated, EnvelopeMoved, EnvelopeSpent, GuardianSet, SignerRotated,
    StreamOpened, Transferred, Withdrawn,
};
use crate::storage::{self, DataKey};
use crate::streams::{self, MAX_MONTHS, MAX_STREAMS_PER_SIDE, SECONDS_PER_MONTH};
use crate::types::{
    Action, CreateEnvelopeArgs, EnvelopeAmountArgs, OpenStreamArgs, Payee, SpendArgs, Stream,
    StreamStatus, TransferArgs, WithdrawArgs,
};

pub const MAX_MEMO: u32 = 64;
pub const MAX_NAME: u32 = 32;
pub const MAX_ENVELOPES: u32 = 16;

/// Runs `action` against `account`. Returns a new envelope or stream id where one is created,
/// otherwise 0.
pub fn dispatch(env: &Env, account: u64, action: Action) -> Result<u64, Error> {
    // Pull in anything streamed to this member so their balance is current.
    streams::settle_incoming(env, account)?;
    match action {
        Action::Transfer(a) => transfer(env, account, a),
        Action::Withdraw(a) => withdraw(env, account, a),
        Action::CreateEnvelope(a) => create_envelope(env, account, a),
        Action::FundEnvelope(a) => fund_envelope(env, account, a),
        Action::DrainEnvelope(a) => drain_envelope(env, account, a),
        Action::SetEnvelopeCap(a) => set_envelope_cap(env, account, a),
        Action::SpendEnvelope(a) => spend_envelope(env, account, a),
        Action::OpenStream(a) => open_stream(env, account, a),
        Action::CloseStream(id) => close_stream(env, account, id),
        Action::SetGuardian(g) => set_guardian(env, account, g),
        Action::RotateSigner(s) => rotate_signer(env, account, s),
    }
}

/// Actions a guardian may not take for its ward.
pub fn owner_only(action: &Action) -> bool {
    matches!(action, Action::SetGuardian(_) | Action::RotateSigner(_))
}

fn positive(amount: i128) -> Result<(), Error> {
    if amount > 0 {
        Ok(())
    } else {
        Err(Error::InvalidAmount)
    }
}

fn memo_ok(memo: &String) -> Result<(), Error> {
    if memo.len() <= MAX_MEMO {
        Ok(())
    } else {
        Err(Error::MemoTooLong)
    }
}

fn transfer(env: &Env, from: u64, a: TransferArgs) -> Result<u64, Error> {
    positive(a.amount)?;
    memo_ok(&a.memo)?;
    storage::require_asset(env, &a.asset)?;
    if a.to == from {
        return Err(Error::SelfPayment);
    }
    if !storage::has_member(env, a.to) {
        return Err(Error::MemberNotFound);
    }
    storage::debit(env, from, &a.asset, a.amount)?;
    storage::credit(env, a.to, &a.asset, a.amount)?;
    Transferred {
        from,
        to: a.to,
        asset: a.asset,
        amount: a.amount,
        memo: a.memo,
    }
    .publish(env);
    Ok(0)
}

/// Pays out of the colony to an ordinary address.
fn pay_out(env: &Env, asset: &Address, to: &Address, amount: i128) -> Result<(), Error> {
    storage::add_liability(env, asset, -amount)?;
    token::TokenClient::new(env, asset).transfer(&env.current_contract_address(), to, &amount);
    Ok(())
}

fn withdraw(env: &Env, member: u64, a: WithdrawArgs) -> Result<u64, Error> {
    positive(a.amount)?;
    storage::require_asset(env, &a.asset)?;
    storage::debit(env, member, &a.asset, a.amount)?;
    pay_out(env, &a.asset, &a.to, a.amount)?;
    Withdrawn {
        member_id: member,
        asset: a.asset,
        to: a.to,
        amount: a.amount,
    }
    .publish(env);
    Ok(0)
}

fn create_envelope(env: &Env, member: u64, a: CreateEnvelopeArgs) -> Result<u64, Error> {
    storage::require_asset(env, &a.asset)?;
    positive(a.monthly_cap)?;
    if a.name.is_empty() || a.name.len() > MAX_NAME {
        return Err(Error::InvalidName);
    }
    let mut m = storage::member(env, member)?;
    if m.envelope_count >= MAX_ENVELOPES {
        return Err(Error::TooManyEnvelopes);
    }
    let id = m.envelope_count;
    m.envelope_count += 1;
    storage::save_member(env, &m);
    let e = crate::types::Envelope {
        id,
        name: a.name.clone(),
        asset: a.asset.clone(),
        balance: 0,
        monthly_cap: a.monthly_cap,
        window: month_index(env.ledger().timestamp()),
        spent: 0,
    };
    storage::save_envelope(env, member, &e);
    EnvelopeCreated {
        member_id: member,
        envelope: id,
        name: a.name,
        asset: a.asset,
        monthly_cap: a.monthly_cap,
    }
    .publish(env);
    Ok(id as u64)
}

fn fund_envelope(env: &Env, member: u64, a: EnvelopeAmountArgs) -> Result<u64, Error> {
    positive(a.amount)?;
    let mut e = storage::envelope(env, member, a.envelope)?;
    storage::debit(env, member, &e.asset, a.amount)?;
    e.balance = e.balance.checked_add(a.amount).ok_or(Error::Overflow)?;
    storage::save_envelope(env, member, &e);
    EnvelopeMoved {
        member_id: member,
        envelope: e.id,
        amount: a.amount,
        balance: e.balance,
    }
    .publish(env);
    Ok(0)
}

fn drain_envelope(env: &Env, member: u64, a: EnvelopeAmountArgs) -> Result<u64, Error> {
    positive(a.amount)?;
    let mut e = storage::envelope(env, member, a.envelope)?;
    if e.balance < a.amount {
        return Err(Error::InsufficientBalance);
    }
    e.balance -= a.amount;
    storage::credit(env, member, &e.asset, a.amount)?;
    storage::save_envelope(env, member, &e);
    EnvelopeMoved {
        member_id: member,
        envelope: e.id,
        amount: -a.amount,
        balance: e.balance,
    }
    .publish(env);
    Ok(0)
}

fn set_envelope_cap(env: &Env, member: u64, a: EnvelopeAmountArgs) -> Result<u64, Error> {
    positive(a.amount)?;
    let mut e = storage::envelope(env, member, a.envelope)?;
    e.monthly_cap = a.amount;
    storage::save_envelope(env, member, &e);
    EnvelopeCapSet {
        member_id: member,
        envelope: e.id,
        monthly_cap: a.amount,
    }
    .publish(env);
    Ok(0)
}

fn spend_envelope(env: &Env, member: u64, a: SpendArgs) -> Result<u64, Error> {
    positive(a.amount)?;
    memo_ok(&a.memo)?;
    let mut e = storage::envelope(env, member, a.envelope)?;
    let window = month_index(env.ledger().timestamp());
    if e.window != window {
        e.window = window;
        e.spent = 0;
    }
    let spent = e.spent.checked_add(a.amount).ok_or(Error::Overflow)?;
    if spent > e.monthly_cap {
        return Err(Error::EnvelopeCapExceeded);
    }
    if e.balance < a.amount {
        return Err(Error::InsufficientBalance);
    }
    e.balance -= a.amount;
    e.spent = spent;
    storage::save_envelope(env, member, &e);
    match &a.payee {
        Payee::Member(to) => {
            if *to == member {
                return Err(Error::SelfPayment);
            }
            if !storage::has_member(env, *to) {
                return Err(Error::MemberNotFound);
            }
            storage::credit(env, *to, &e.asset, a.amount)?;
        }
        Payee::External(to) => pay_out(env, &e.asset, to, a.amount)?,
    }
    EnvelopeSpent {
        member_id: member,
        envelope: e.id,
        payee: a.payee,
        amount: a.amount,
        memo: a.memo,
        spent_in_window: e.spent,
    }
    .publish(env);
    Ok(0)
}

fn open_stream(env: &Env, from: u64, a: OpenStreamArgs) -> Result<u64, Error> {
    storage::require_asset(env, &a.asset)?;
    positive(a.monthly_rate)?;
    if a.months == 0 || a.months > MAX_MONTHS {
        return Err(Error::InvalidStream);
    }
    if a.to == from {
        return Err(Error::SelfPayment);
    }
    if !storage::has_member(env, a.to) {
        return Err(Error::MemberNotFound);
    }
    let out_key = DataKey::StreamsOut(from);
    let in_key = DataKey::StreamsIn(a.to);
    let mut outs = streams::purge_finished(env, &storage::stream_list(env, &out_key))?;
    let mut ins = streams::purge_finished(env, &storage::stream_list(env, &in_key))?;
    if outs.len() >= MAX_STREAMS_PER_SIDE || ins.len() >= MAX_STREAMS_PER_SIDE {
        return Err(Error::TooManyStreams);
    }
    let escrow = a
        .monthly_rate
        .checked_mul(a.months as i128)
        .ok_or(Error::Overflow)?;
    storage::debit(env, from, &a.asset, escrow)?;

    let id = storage::next_id(env, &DataKey::NextStream)?;
    let start = env.ledger().timestamp();
    let end = start
        .checked_add(SECONDS_PER_MONTH * a.months as u64)
        .ok_or(Error::Overflow)?;
    let s = Stream {
        id,
        from,
        to: a.to,
        asset: a.asset.clone(),
        monthly_rate: a.monthly_rate,
        start,
        end,
        escrow,
        paid: 0,
        status: StreamStatus::Active,
    };
    storage::save_stream(env, &s);
    outs.push_back(id);
    ins.push_back(id);
    storage::save_stream_list(env, &out_key, &outs);
    storage::save_stream_list(env, &in_key, &ins);
    StreamOpened {
        stream_id: id,
        from,
        to: a.to,
        asset: a.asset,
        monthly_rate: a.monthly_rate,
        start,
        end,
        escrow,
    }
    .publish(env);
    Ok(id)
}

fn close_stream(env: &Env, member: u64, id: u64) -> Result<u64, Error> {
    let mut s = storage::stream(env, id)?;
    if s.from != member {
        return Err(Error::NotAuthorized);
    }
    streams::close(env, &mut s)?;
    Ok(0)
}

fn set_guardian(env: &Env, member: u64, guardian: Option<u64>) -> Result<u64, Error> {
    if let Some(g) = guardian {
        if g == member {
            return Err(Error::SelfPayment);
        }
        if !storage::has_member(env, g) {
            return Err(Error::MemberNotFound);
        }
    }
    let mut m = storage::member(env, member)?;
    m.guardian = guardian;
    storage::save_member(env, &m);
    GuardianSet {
        member_id: member,
        guardian,
    }
    .publish(env);
    Ok(0)
}

fn rotate_signer(env: &Env, member: u64, signer: crate::types::Signer) -> Result<u64, Error> {
    auth::validate_signer(&signer)?;
    let new_key = auth::signer_key(env, &signer);
    if storage::signer_owner(env, &new_key).is_some() {
        return Err(Error::SignerTaken);
    }
    let mut m = storage::member(env, member)?;
    storage::clear_signer_owner(env, &auth::signer_key(env, &m.signer));
    storage::set_signer_owner(env, &new_key, member);
    m.signer = signer;
    storage::save_member(env, &m);
    SignerRotated {
        member_id: member,
        signer_kind: auth::signer_kind(&m.signer),
    }
    .publish(env);
    Ok(0)
}
