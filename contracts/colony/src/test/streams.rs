use super::*;
use crate::streams::SECONDS_PER_MONTH;
use crate::{OpenStreamArgs, StreamStatus};

fn open(
    t: &T,
    from: &Member,
    to: &Member,
    rate: i128,
    months: u32,
) -> Result<u64, Result<Error, soroban_sdk::InvokeError>> {
    t.exec(
        from,
        Action::OpenStream(OpenStreamArgs {
            to: to.id,
            asset: t.xlm.clone(),
            monthly_rate: rate,
            months,
        }),
    )
}

/// 3,000 XLM a month: exactly 1,000 XLM every 10 days.
const RATE: i128 = 3_000 * XLM;

#[test]
fn open_escrows_and_starts_at_zero() {
    let t = setup();
    let boss = t.join_ed(1);
    let dev = t.join_ed(2);
    t.deposit(&boss, &t.xlm, 10_000 * XLM);
    let id = open(&t, &boss, &dev, RATE, 3).unwrap();
    assert_eq!(id, 1);
    assert_eq!(t.colony.balance(&boss.id, &t.xlm), 1_000 * XLM);
    let v = t.colony.stream(&id);
    assert_eq!(v.accrued, 0);
    assert_eq!(v.claimable, 0);
    assert_eq!(v.stream.escrow, 9_000 * XLM);
    assert_eq!(v.stream.end - v.stream.start, 3 * SECONDS_PER_MONTH);
    assert_eq!(t.colony.streams_of(&boss.id).0.len(), 1);
    assert_eq!(t.colony.streams_of(&dev.id).1.len(), 1);
    // tick at t0 pays nothing.
    assert_eq!(t.colony.tick(&id), 0);
}

#[test]
fn accrues_per_second_and_tick_pays_out() {
    let t = setup();
    let boss = t.join_ed(1);
    let dev = t.join_ed(2);
    t.deposit(&boss, &t.xlm, 10_000 * XLM);
    let id = open(&t, &boss, &dev, RATE, 3).unwrap();

    t.advance(1);
    // 3e10 stroops / 2,592,000 s = 11,574.07... -> floor
    assert_eq!(t.colony.stream(&id).accrued, 11_574);
    t.advance(10 * 86_400 - 1);
    assert_eq!(t.colony.stream(&id).accrued, 1_000 * XLM);
    // Anyone can tick; it pays exactly what accrued.
    assert_eq!(t.colony.tick(&id), 1_000 * XLM);
    assert_eq!(t.colony.balance(&dev.id, &t.xlm), 1_000 * XLM);
    assert_eq!(t.colony.tick(&id), 0);
    t.advance(5 * 86_400);
    assert_eq!(t.colony.tick(&id), 500 * XLM);
    assert_eq!(t.colony.stream(&id).stream.paid, 1_500 * XLM);
}

#[test]
fn close_pays_accrued_and_refunds_the_rest() {
    let t = setup();
    let boss = t.join_ed(1);
    let dev = t.join_ed(2);
    t.deposit(&boss, &t.xlm, 10_000 * XLM);
    let id = open(&t, &boss, &dev, RATE, 3).unwrap();
    t.advance(20 * 86_400);
    assert_eq!(
        t.exec(&dev, Action::CloseStream(id)),
        err(Error::NotAuthorized)
    );
    assert_eq!(t.exec(&boss, Action::CloseStream(id)), Ok(0));
    assert_eq!(t.colony.balance(&dev.id, &t.xlm), 2_000 * XLM);
    assert_eq!(t.colony.balance(&boss.id, &t.xlm), 8_000 * XLM);
    let v = t.colony.stream(&id);
    assert_eq!(v.stream.status, StreamStatus::Closed);
    assert_eq!(t.colony.streams_of(&boss.id).0.len(), 0);
    assert_eq!(t.colony.streams_of(&dev.id).1.len(), 0);
    assert_eq!(t.colony.try_tick(&id), Err(Ok(Error::StreamNotActive)));
    assert_eq!(
        t.exec(&boss, Action::CloseStream(id)),
        err(Error::StreamNotActive)
    );
}

#[test]
fn full_term_pays_the_whole_escrow() {
    let t = setup();
    let boss = t.join_ed(1);
    let dev = t.join_ed(2);
    t.deposit(&boss, &t.xlm, 10_000 * XLM);
    // Odd rate so per-second accrual has a remainder.
    let rate = 1_000_000_007;
    let id = open(&t, &boss, &dev, rate, 2).unwrap();
    t.advance(2 * SECONDS_PER_MONTH + 3_600);
    assert_eq!(t.colony.tick(&id), 2 * rate);
    let v = t.colony.stream(&id);
    assert_eq!(v.stream.status, StreamStatus::Completed);
    assert_eq!(v.stream.paid, v.stream.escrow);
    assert_eq!(t.colony.streams_of(&dev.id).1.len(), 0);
    assert_eq!(t.colony.try_tick(&id), Err(Ok(Error::StreamNotActive)));
}

#[test]
fn rounding_dust_stays_in_escrow_and_nothing_leaks() {
    let t = setup();
    let boss = t.join_ed(1);
    let dev = t.join_ed(2);
    t.deposit(&boss, &t.xlm, 10_000 * XLM);
    let rate = 1_000_000_007; // not a multiple of SECONDS_PER_MONTH
    let id = open(&t, &boss, &dev, rate, 1).unwrap();
    let mut paid = 0;
    // Many small ticks must add up to the same as one big one.
    for _ in 0..1_000 {
        t.advance(7);
        paid += t.colony.tick(&id);
    }
    let expected = rate * 7_000 / SECONDS_PER_MONTH as i128;
    assert_eq!(paid, expected);
    assert_eq!(t.colony.balance(&dev.id, &t.xlm), expected);
    t.exec(&boss, Action::CloseStream(id)).unwrap();
    // Recipient + refund == escrow; the colony's books still balance.
    let refunded = t.colony.balance(&boss.id, &t.xlm) - (10_000 * XLM - rate);
    assert_eq!(expected + refunded, rate);
    assert_eq!(t.owed(&t.xlm, &[&boss, &dev]), 10_000 * XLM);
    assert_eq!(t.colony.stats().liabilities.get(0), Some(10_000 * XLM));
}

#[test]
fn recipient_can_spend_accrued_without_a_tick() {
    let t = setup();
    let boss = t.join_ed(1);
    let dev = t.join_ed(2);
    let landlord = t.join_ed(3);
    t.deposit(&boss, &t.xlm, 10_000 * XLM);
    open(&t, &boss, &dev, RATE, 3).unwrap();
    t.advance(10 * 86_400);
    // dev's balance is still 0 on record, but executing settles incoming streams first.
    assert_eq!(t.colony.balance(&dev.id, &t.xlm), 0);
    assert_eq!(
        t.exec(&dev, t.transfer(&dev, &landlord, &t.xlm, 900 * XLM)),
        Ok(0)
    );
    assert_eq!(t.colony.balance(&dev.id, &t.xlm), 100 * XLM);
}

#[test]
fn stream_validation() {
    let t = setup();
    let boss = t.join_ed(1);
    let dev = t.join_ed(2);
    t.deposit(&boss, &t.xlm, 100 * XLM);
    assert_eq!(open(&t, &boss, &dev, RATE, 0), err(Error::InvalidStream));
    assert_eq!(open(&t, &boss, &dev, RATE, 13), err(Error::InvalidStream));
    assert_eq!(open(&t, &boss, &dev, 0, 1), err(Error::InvalidAmount));
    assert_eq!(open(&t, &boss, &boss, XLM, 1), err(Error::SelfPayment));
    assert_eq!(
        open(&t, &boss, &dev, 101 * XLM, 1),
        err(Error::InsufficientBalance)
    );
    assert_eq!(open(&t, &boss, &dev, 100 * XLM, 1), Ok(1));
}

#[test]
fn at_most_sixteen_streams_each_way() {
    let t = setup();
    let boss = t.join_ed(1);
    let dev = t.join_ed(2);
    t.deposit(&boss, &t.xlm, 1_000 * XLM);
    for _ in 0..16 {
        open(&t, &boss, &dev, XLM, 1).unwrap();
    }
    assert_eq!(open(&t, &boss, &dev, XLM, 1), err(Error::TooManyStreams));
}

#[test]
fn finished_streams_free_their_slots() {
    let t = setup();
    let boss = t.join_ed(1);
    let dev = t.join_ed(2);
    t.deposit(&boss, &t.xlm, 1_000 * XLM);
    for _ in 0..16 {
        open(&t, &boss, &dev, XLM, 1).unwrap();
    }
    assert_eq!(open(&t, &boss, &dev, XLM, 1), err(Error::TooManyStreams));
    // All sixteen run their term; completion only changes each stream's own record...
    t.advance(SECONDS_PER_MONTH);
    for id in 1..=16u64 {
        t.colony.tick(&id);
    }
    assert_eq!(t.colony.balance(&dev.id, &t.xlm), 16 * XLM);
    assert_eq!(t.colony.streams_of(&dev.id).1.len(), 0);
    // ...and the next open drops them from the lists, so there is room again.
    assert_eq!(open(&t, &boss, &dev, XLM, 1), Ok(17));
}

#[test]
fn settle_touches_the_same_keys_whatever_the_clock() {
    // Regression for a testnet failure: `close` simulated with nothing newly accrued left the
    // recipient's balance out of the footprint, then failed on apply a ledger later. Settling
    // now always writes the recipient balance, so a zero-delta tick still records it.
    let t = setup();
    let boss = t.join_ed(1);
    let dev = t.join_ed(2);
    t.deposit(&boss, &t.xlm, 100 * XLM);
    let id = open(&t, &boss, &dev, XLM, 1).unwrap();
    assert_eq!(t.colony.tick(&id), 0);
    let written = t.env.cost_estimate().resources().write_entries;
    t.advance(60);
    assert!(t.colony.tick(&id) > 0);
    assert_eq!(t.env.cost_estimate().resources().write_entries, written);
}
