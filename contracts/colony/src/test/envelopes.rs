use super::*;
use crate::{CreateEnvelopeArgs, EnvelopeAmountArgs, Payee, SpendArgs};

/// 2026-12-31T23:59:00Z
const DEC_31_LAST_MINUTE: u64 = 1_798_761_540;

fn create(t: &T, m: &Member, name: &str, cap: i128) -> u32 {
    t.exec(
        m,
        Action::CreateEnvelope(CreateEnvelopeArgs {
            name: String::from_str(&t.env, name),
            asset: t.xlm.clone(),
            monthly_cap: cap,
        }),
    )
    .unwrap() as u32
}

fn fund(
    t: &T,
    m: &Member,
    envelope: u32,
    amount: i128,
) -> Result<u64, Result<Error, soroban_sdk::InvokeError>> {
    t.exec(
        m,
        Action::FundEnvelope(EnvelopeAmountArgs { envelope, amount }),
    )
}

fn spend(
    t: &T,
    m: &Member,
    envelope: u32,
    payee: Payee,
    amount: i128,
) -> Result<u64, Result<Error, soroban_sdk::InvokeError>> {
    t.exec(
        m,
        Action::SpendEnvelope(SpendArgs {
            envelope,
            payee,
            amount,
            memo: String::from_str(&t.env, "groceries"),
        }),
    )
}

#[test]
fn create_fund_and_spend() {
    let t = setup();
    let a = t.join_ed(1);
    let shop = t.join_ed(2);
    t.deposit(&a, &t.xlm, 100 * XLM);
    assert_eq!(create(&t, &a, "Groceries", 40 * XLM), 0);
    assert_eq!(create(&t, &a, "Rent", 60 * XLM), 1);
    assert_eq!(fund(&t, &a, 0, 30 * XLM), Ok(0));
    assert_eq!(t.colony.balance(&a.id, &t.xlm), 70 * XLM);

    assert_eq!(spend(&t, &a, 0, Payee::Member(shop.id), 12 * XLM), Ok(0));
    let envs = t.colony.envelopes(&a.id);
    assert_eq!(envs.len(), 2);
    let g = envs.get(0).unwrap();
    assert_eq!(g.name, String::from_str(&t.env, "Groceries"));
    assert_eq!(g.balance, 18 * XLM);
    assert_eq!(g.spent, 12 * XLM);
    assert_eq!(t.colony.balance(&shop.id, &t.xlm), 12 * XLM);
    assert_eq!(t.owed(&t.xlm, &[&a, &shop]), 100 * XLM);
}

#[test]
fn cap_is_enforced_within_a_month() {
    let t = setup();
    let a = t.join_ed(1);
    let shop = t.join_ed(2);
    t.deposit(&a, &t.xlm, 100 * XLM);
    create(&t, &a, "Fun", 10 * XLM);
    fund(&t, &a, 0, 50 * XLM).unwrap();
    assert_eq!(spend(&t, &a, 0, Payee::Member(shop.id), 6 * XLM), Ok(0));
    assert_eq!(
        spend(&t, &a, 0, Payee::Member(shop.id), 5 * XLM),
        err(Error::EnvelopeCapExceeded)
    );
    assert_eq!(spend(&t, &a, 0, Payee::Member(shop.id), 4 * XLM), Ok(0));
    // Still the same month two weeks later.
    t.advance(13 * 86_400);
    assert_eq!(
        spend(&t, &a, 0, Payee::Member(shop.id), 1),
        err(Error::EnvelopeCapExceeded)
    );
}

#[test]
fn cap_resets_across_the_month_boundary() {
    let t = setup();
    let a = t.join_ed(1);
    let shop = t.join_ed(2);
    t.deposit(&a, &t.xlm, 100 * XLM);
    create(&t, &a, "Fun", 10 * XLM);
    fund(&t, &a, 0, 50 * XLM).unwrap();

    t.set_time(DEC_31_LAST_MINUTE);
    assert_eq!(spend(&t, &a, 0, Payee::Member(shop.id), 10 * XLM), Ok(0));
    assert_eq!(
        spend(&t, &a, 0, Payee::Member(shop.id), XLM),
        err(Error::EnvelopeCapExceeded)
    );
    // Two minutes later it's January: a fresh window.
    t.advance(120);
    assert_eq!(spend(&t, &a, 0, Payee::Member(shop.id), 10 * XLM), Ok(0));
    let e = t.colony.envelopes(&a.id).get(0).unwrap();
    assert_eq!(e.window, 2027 * 12);
    assert_eq!(e.spent, 10 * XLM);
    assert_eq!(e.balance, 30 * XLM);
}

#[test]
fn spend_needs_envelope_balance() {
    let t = setup();
    let a = t.join_ed(1);
    let shop = t.join_ed(2);
    t.deposit(&a, &t.xlm, 100 * XLM);
    create(&t, &a, "Fun", 50 * XLM);
    fund(&t, &a, 0, 5 * XLM).unwrap();
    assert_eq!(
        spend(&t, &a, 0, Payee::Member(shop.id), 6 * XLM),
        err(Error::InsufficientBalance)
    );
    // The main balance doesn't back an envelope.
    assert_eq!(t.colony.balance(&a.id, &t.xlm), 95 * XLM);
    assert_eq!(fund(&t, &a, 0, 96 * XLM), err(Error::InsufficientBalance));
}

#[test]
fn spend_to_an_outside_address_pays_out() {
    let t = setup();
    let a = t.join_ed(1);
    t.deposit(&a, &t.xlm, 20 * XLM);
    create(&t, &a, "Bills", 20 * XLM);
    fund(&t, &a, 0, 20 * XLM).unwrap();
    let utility = Address::generate(&t.env);
    assert_eq!(
        spend(&t, &a, 0, Payee::External(utility.clone()), 7 * XLM),
        Ok(0)
    );
    assert_eq!(t.token(&t.xlm).balance(&utility), 7 * XLM);
    assert_eq!(t.token(&t.xlm).balance(&t.id), 13 * XLM);
    assert_eq!(t.colony.stats().liabilities.get(0), Some(13 * XLM));
}

#[test]
fn drain_returns_money_to_main_balance() {
    let t = setup();
    let a = t.join_ed(1);
    t.deposit(&a, &t.xlm, 20 * XLM);
    create(&t, &a, "Trip", 20 * XLM);
    fund(&t, &a, 0, 15 * XLM).unwrap();
    assert_eq!(
        t.exec(
            &a,
            Action::DrainEnvelope(EnvelopeAmountArgs {
                envelope: 0,
                amount: 16 * XLM
            })
        ),
        err(Error::InsufficientBalance)
    );
    assert_eq!(
        t.exec(
            &a,
            Action::DrainEnvelope(EnvelopeAmountArgs {
                envelope: 0,
                amount: 10 * XLM
            })
        ),
        Ok(0)
    );
    assert_eq!(t.colony.balance(&a.id, &t.xlm), 15 * XLM);
    assert_eq!(t.colony.envelopes(&a.id).get(0).unwrap().balance, 5 * XLM);
}

#[test]
fn set_cap_and_limits() {
    let t = setup();
    let a = t.join_ed(1);
    let shop = t.join_ed(2);
    t.deposit(&a, &t.xlm, 20 * XLM);
    create(&t, &a, "Fun", 2 * XLM);
    fund(&t, &a, 0, 10 * XLM).unwrap();
    assert_eq!(
        t.exec(
            &a,
            Action::SetEnvelopeCap(EnvelopeAmountArgs {
                envelope: 0,
                amount: 8 * XLM
            })
        ),
        Ok(0)
    );
    assert_eq!(spend(&t, &a, 0, Payee::Member(shop.id), 8 * XLM), Ok(0));
    assert_eq!(
        spend(&t, &a, 3, Payee::Member(shop.id), XLM),
        err(Error::EnvelopeNotFound)
    );
    assert_eq!(
        spend(&t, &a, 0, Payee::Member(a.id), 0),
        err(Error::InvalidAmount)
    );
    let bad_name = t.exec(
        &a,
        Action::CreateEnvelope(CreateEnvelopeArgs {
            name: String::from_str(&t.env, ""),
            asset: t.xlm.clone(),
            monthly_cap: XLM,
        }),
    );
    assert_eq!(bad_name, err(Error::InvalidName));
}

#[test]
fn at_most_sixteen_envelopes() {
    let t = setup();
    let a = t.join_ed(1);
    for i in 0..16 {
        assert_eq!(create(&t, &a, "E", XLM), i);
    }
    assert_eq!(
        t.exec(
            &a,
            Action::CreateEnvelope(CreateEnvelopeArgs {
                name: String::from_str(&t.env, "One too many"),
                asset: t.xlm.clone(),
                monthly_cap: XLM,
            })
        ),
        err(Error::TooManyEnvelopes)
    );
}
