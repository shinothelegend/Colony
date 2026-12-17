//! Payroll streams. The sender's whole escrow leaves their balance at open; the recipient's share
//! accrues per second of ledger time and is paid into their balance on `tick` (anyone may call it)
//! or automatically before the recipient's next signed action.
//!
//! Ledger time is whole seconds: CAP-88 adds millisecond close times to the ledger header, but the
//! Soroban host still exposes only the whole-second close time to contracts.
//!
//! Dust: accrued(t) = floor(rate * elapsed / SECONDS_PER_MONTH) is recomputed from the start each
//! time, so rounding never compounds. Whatever has not accrued stays in escrow; at full term
//! accrued == rate * months == escrow exactly, and on early close the sender gets escrow - accrued.
//!
//! Footprint rule: a transaction's storage footprint is fixed at simulation, but ledger time moves
//! on before it applies. So nothing here may touch a storage key only because time has passed:
//! `settle` always writes the recipient's balance (even with nothing new due), and completing a
//! stream only changes its own record. Finished streams leave the members' lists on the next
//! `open_stream` (`purge_finished`) or on an explicit close.
use soroban_sdk::{Env, Vec};

use crate::error::Error;
use crate::events::{StreamClosed, StreamTicked};
use crate::storage::{self, DataKey};
use crate::types::{Stream, StreamStatus};

/// Streams are priced per 30-day month.
pub const SECONDS_PER_MONTH: u64 = 30 * 86_400;
pub const MAX_MONTHS: u32 = 12;
pub const MAX_STREAMS_PER_SIDE: u32 = 16;

pub fn accrued(s: &Stream, now: u64) -> Result<i128, Error> {
    let t = if now < s.end { now } else { s.end };
    if t <= s.start {
        return Ok(0);
    }
    let elapsed = (t - s.start) as i128;
    let a = s.monthly_rate.checked_mul(elapsed).ok_or(Error::Overflow)? / SECONDS_PER_MONTH as i128;
    Ok(if a < s.escrow { a } else { s.escrow })
}

/// Pays out whatever has accrued since the last settlement and marks the stream completed once its
/// full term has been paid. Returns the amount paid now.
pub fn settle(env: &Env, s: &mut Stream) -> Result<i128, Error> {
    if s.status != StreamStatus::Active {
        return Err(Error::StreamNotActive);
    }
    let now = env.ledger().timestamp();
    let due = accrued(s, now)?;
    let delta = due - s.paid;
    // Written even when delta == 0: see the footprint rule above.
    storage::credit(env, s.to, &s.asset, delta)?;
    if delta > 0 {
        s.paid = due;
        StreamTicked {
            stream_id: s.id,
            to: s.to,
            amount: delta,
            paid: s.paid,
        }
        .publish(env);
    }
    if now >= s.end && s.paid == s.escrow {
        s.status = StreamStatus::Completed;
        StreamClosed {
            stream_id: s.id,
            paid: s.paid,
            refunded: 0,
            completed: true,
        }
        .publish(env);
    }
    storage::save_stream(env, s);
    Ok(delta)
}

/// Sender closes early: settle what accrued, refund the rest of the escrow.
pub fn close(env: &Env, s: &mut Stream) -> Result<i128, Error> {
    settle(env, s)?;
    if s.status != StreamStatus::Active {
        // Settling completed it: nothing left to refund.
        return Ok(0);
    }
    let refund = s.escrow - s.paid;
    storage::credit(env, s.from, &s.asset, refund)?;
    s.status = StreamStatus::Closed;
    storage::remove_from_list(env, &DataKey::StreamsOut(s.from), s.id);
    storage::remove_from_list(env, &DataKey::StreamsIn(s.to), s.id);
    storage::save_stream(env, s);
    StreamClosed {
        stream_id: s.id,
        paid: s.paid,
        refunded: refund,
        completed: false,
    }
    .publish(env);
    Ok(refund)
}

/// Drops streams that are no longer active from a member's list. Depends only on stored status,
/// never on the clock, so it is footprint-safe.
pub fn purge_finished(env: &Env, list: &Vec<u64>) -> Result<Vec<u64>, Error> {
    let mut out = Vec::new(env);
    for id in list.iter() {
        if storage::stream(env, id)?.status == StreamStatus::Active {
            out.push_back(id);
        }
    }
    Ok(out)
}

/// Settles every active stream paying into `member`, so their balance is current before they
/// spend. Bounded by MAX_STREAMS_PER_SIDE.
pub fn settle_incoming(env: &Env, member: u64) -> Result<(), Error> {
    let list = storage::stream_list(env, &DataKey::StreamsIn(member));
    for id in list.iter() {
        let mut s = storage::stream(env, id)?;
        if s.status == StreamStatus::Active {
            settle(env, &mut s)?;
        }
    }
    Ok(())
}
