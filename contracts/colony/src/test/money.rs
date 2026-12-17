use super::*;
use soroban_sdk::testutils::{Events as _, MuxedAddress as _};
use soroban_sdk::xdr::{ContractEventBody, ScVal};
use soroban_sdk::MuxedAddress;

use crate::{Signer as S, WithdrawArgs};

/// Returns `to_muxed_id` from the SAC transfer event of the last invocation, if any.
fn sac_to_muxed_id(t: &T, asset: &Address) -> Option<u64> {
    let events = t.env.events().all().filter_by_contract(asset);
    for e in events.events() {
        let ContractEventBody::V0(body) = &e.body;
        if let ScVal::Map(Some(map)) = &body.data {
            for entry in map.iter() {
                if entry.key == ScVal::Symbol("to_muxed_id".try_into().unwrap()) {
                    if let ScVal::U64(id) = entry.val {
                        return Some(id);
                    }
                }
            }
        }
    }
    None
}

#[test]
fn deposit_credits_member_and_routes_to_w_address() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&b, &t.xlm, 25 * XLM);
    assert_eq!(sac_to_muxed_id(&t, &t.xlm), Some(b.id));
    t.deposit(&a, &t.xlm, 10 * XLM);
    assert_eq!(sac_to_muxed_id(&t, &t.xlm), Some(a.id));

    assert_eq!(t.colony.balance(&a.id, &t.xlm), 10 * XLM);
    assert_eq!(t.colony.balance(&b.id, &t.xlm), 25 * XLM);
    // Two members, one on-chain balance.
    assert_eq!(t.token(&t.xlm).balance(&t.id), 35 * XLM);
    assert_eq!(t.colony.stats().liabilities.get(0), Some(35 * XLM));
    let bals = t.colony.balances(&a.id);
    assert_eq!(bals.get(t.xlm.clone()), Some(10 * XLM));
    assert_eq!(bals.get(t.usdc.clone()), Some(0));
}

#[test]
fn deposit_validates_inputs() {
    let t = setup();
    let a = t.join_ed(1);
    let other = Address::generate(&t.env);
    assert_eq!(
        t.colony.try_deposit(&t.funder, &a.id, &t.xlm, &0),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        t.colony.try_deposit(&t.funder, &77, &t.xlm, &XLM),
        Err(Ok(Error::MemberNotFound))
    );
    assert_eq!(
        t.colony.try_deposit(&t.funder, &a.id, &other, &XLM),
        Err(Ok(Error::AssetNotSupported))
    );
}

#[test]
fn transfer_between_members() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&a, &t.xlm, 10 * XLM);
    assert_eq!(t.exec(&a, t.transfer(&a, &b, &t.xlm, 4 * XLM)), Ok(0));
    assert_eq!(t.colony.balance(&a.id, &t.xlm), 6 * XLM);
    assert_eq!(t.colony.balance(&b.id, &t.xlm), 4 * XLM);
    assert_eq!(t.colony.member(&a.id).nonce, 1);
    // Internal moves don't touch the SAC.
    assert_eq!(t.token(&t.xlm).balance(&t.id), 10 * XLM);
}

#[test]
fn transfer_checks() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&a, &t.xlm, 10 * XLM);
    assert_eq!(
        t.exec(&a, t.transfer(&a, &b, &t.xlm, 11 * XLM)),
        err(Error::InsufficientBalance)
    );
    assert_eq!(
        t.exec(&a, t.transfer(&a, &a, &t.xlm, XLM)),
        err(Error::SelfPayment)
    );
    let ghost = Member {
        id: 99,
        key: Key::Ed(ed25519_dalek::SigningKey::from_bytes(&[99; 32])),
    };
    assert_eq!(
        t.exec(&a, t.transfer(&a, &ghost, &t.xlm, XLM)),
        err(Error::MemberNotFound)
    );
    let long = String::from_str(&t.env, &"x".repeat(65));
    assert_eq!(
        t.exec(
            &a,
            Action::Transfer(TransferArgs {
                to: b.id,
                asset: t.xlm.clone(),
                amount: XLM,
                memo: long
            })
        ),
        err(Error::MemoTooLong)
    );
    // Failed actions leave the nonce where it was.
    assert_eq!(t.colony.member(&a.id).nonce, 0);
}

#[test]
fn wrong_signer_is_rejected() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&a, &t.xlm, 10 * XLM);
    // b signs an intent that claims to come from a.
    let action = t.transfer(&a, &b, &t.xlm, 10 * XLM);
    let vu = t.valid_until();
    let hash = t.colony.intent_hash(&a.id, &a.id, &0, &vu, &action);
    let forged = b.sign_hash(&t.env, &hash.to_array(), &PASSKEY_OK);
    let r = t
        .colony
        .try_execute(&t.relayer, &a.id, &a.id, &0, &vu, &action, &forged);
    assert!(r.is_err());
    assert_eq!(t.colony.balance(&a.id, &t.xlm), 10 * XLM);
}

#[test]
fn signature_kind_must_match_signer() {
    let t = setup();
    let a = t.join_ed(1);
    let p = t.join_passkey(2);
    t.deposit(&a, &t.xlm, XLM);
    let action = t.transfer(&a, &p, &t.xlm, XLM);
    let vu = t.valid_until();
    let hash = t.colony.intent_hash(&a.id, &a.id, &0, &vu, &action);
    let sig = p.sign_hash(&t.env, &hash.to_array(), &PASSKEY_OK);
    assert_eq!(
        flatten(
            t.colony
                .try_execute(&t.relayer, &a.id, &a.id, &0, &vu, &action, &sig)
        ),
        err(Error::NotAuthorized)
    );
}

#[test]
fn tampered_action_is_rejected() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&a, &t.xlm, 10 * XLM);
    let signed = t.transfer(&a, &b, &t.xlm, XLM);
    let vu = t.valid_until();
    let sig = a.sign(&t, a.id, 0, vu, &signed);
    let swapped = t.transfer(&a, &b, &t.xlm, 10 * XLM);
    assert!(t
        .colony
        .try_execute(&t.relayer, &a.id, &a.id, &0, &vu, &swapped, &sig)
        .is_err());
}

#[test]
fn replay_and_expiry_are_rejected() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&a, &t.xlm, 10 * XLM);
    let action = t.transfer(&a, &b, &t.xlm, XLM);
    let vu = t.valid_until();
    let sig = a.sign(&t, a.id, 0, vu, &action);
    assert_eq!(
        flatten(
            t.colony
                .try_execute(&t.relayer, &a.id, &a.id, &0, &vu, &action, &sig)
        ),
        Ok(0)
    );
    // Same signed intent again.
    assert_eq!(
        flatten(
            t.colony
                .try_execute(&t.relayer, &a.id, &a.id, &0, &vu, &action, &sig)
        ),
        err(Error::BadNonce)
    );
    // Signed for nonce 1 but submitted after it expired.
    let sig1 = a.sign(&t, a.id, 1, vu, &action);
    t.env.ledger().with_mut(|l| l.sequence_number = vu + 1);
    assert_eq!(
        flatten(
            t.colony
                .try_execute(&t.relayer, &a.id, &a.id, &1, &vu, &action, &sig1)
        ),
        err(Error::IntentExpired)
    );
    assert_eq!(t.colony.balance(&b.id, &t.xlm), XLM);
}

#[test]
fn intent_is_bound_to_this_colony() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&a, &t.xlm, 10 * XLM);
    // A second colony deployment with the same member ids.
    let other = t.env.register(
        Colony,
        (
            t.admin.clone(),
            t.relayer.clone(),
            vec![&t.env, t.xlm.clone()],
            100u32,
            vec![&t.env, rp_hash(&t.env, RP_ID)],
        ),
    );
    let other = ColonyClient::new(&t.env, &other);
    let action = t.transfer(&a, &b, &t.xlm, XLM);
    let vu = t.valid_until();
    let foreign_hash = other.intent_hash(&a.id, &a.id, &0, &vu, &action);
    let sig = a.sign_hash(&t.env, &foreign_hash.to_array(), &PASSKEY_OK);
    assert!(t
        .colony
        .try_execute(&t.relayer, &a.id, &a.id, &0, &vu, &action, &sig)
        .is_err());
}

#[test]
fn withdraw_pays_out_of_the_colony() {
    let t = setup();
    let a = t.join_ed(1);
    t.deposit(&a, &t.xlm, 10 * XLM);
    let dest = Address::generate(&t.env);
    let r = t.exec(
        &a,
        Action::Withdraw(WithdrawArgs {
            asset: t.xlm.clone(),
            amount: 3 * XLM,
            to: dest.clone(),
        }),
    );
    assert_eq!(r, Ok(0));
    assert_eq!(t.token(&t.xlm).balance(&dest), 3 * XLM);
    assert_eq!(t.token(&t.xlm).balance(&t.id), 7 * XLM);
    assert_eq!(t.colony.balance(&a.id, &t.xlm), 7 * XLM);
    assert_eq!(t.colony.stats().liabilities.get(0), Some(7 * XLM));
    assert_eq!(
        t.exec(
            &a,
            Action::Withdraw(WithdrawArgs {
                asset: t.xlm.clone(),
                amount: 8 * XLM,
                to: dest,
            })
        ),
        err(Error::InsufficientBalance)
    );
}

#[test]
fn guardian_acts_for_ward_but_cannot_take_it_over() {
    let t = setup();
    let parent = t.join_ed(1);
    let kid = t.join_ed(2);
    let shop = t.join_ed(3);
    t.deposit(&kid, &t.xlm, 10 * XLM);

    // Not yet a guardian.
    assert_eq!(
        t.exec_for(&parent, kid.id, t.transfer(&kid, &shop, &t.xlm, XLM)),
        err(Error::NotGuardian)
    );
    assert_eq!(t.exec(&kid, Action::SetGuardian(Some(parent.id))), Ok(0));
    assert_eq!(
        t.exec_for(&parent, kid.id, t.transfer(&kid, &shop, &t.xlm, XLM)),
        Ok(0)
    );
    assert_eq!(t.colony.balance(&shop.id, &t.xlm), XLM);
    // The guardian's own nonce moved, not the ward's (the rejected first attempt rolled back).
    assert_eq!(t.colony.member(&parent.id).nonce, 1);
    assert_eq!(t.colony.member(&kid.id).nonce, 1);

    let new_key = ed25519_dalek::SigningKey::from_bytes(&[42; 32]);
    let new_signer = S::Ed25519(BytesN::from_array(
        &t.env,
        &new_key.verifying_key().to_bytes(),
    ));
    assert_eq!(
        t.exec_for(&parent, kid.id, Action::RotateSigner(new_signer)),
        err(Error::NotAuthorized)
    );
    assert_eq!(
        t.exec_for(&parent, kid.id, Action::SetGuardian(None)),
        err(Error::NotAuthorized)
    );
}

#[test]
fn rotate_signer_moves_control() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&a, &t.xlm, 10 * XLM);
    let new_key = ed25519_dalek::SigningKey::from_bytes(&[42; 32]);
    let new_signer = S::Ed25519(BytesN::from_array(
        &t.env,
        &new_key.verifying_key().to_bytes(),
    ));
    let old_signer = t.colony.member(&a.id).signer;
    assert_eq!(t.exec(&a, Action::RotateSigner(new_signer.clone())), Ok(0));
    assert_eq!(t.colony.member_of(&new_signer), Some(a.id));
    assert_eq!(t.colony.member_of(&old_signer), None);
    // The old key no longer works; the new one does.
    assert!(t.exec(&a, t.transfer(&a, &b, &t.xlm, XLM)).is_err());
    let a2 = Member {
        id: a.id,
        key: Key::Ed(new_key),
    };
    assert_eq!(t.exec(&a2, t.transfer(&a, &b, &t.xlm, XLM)), Ok(0));
    // Can't rotate onto a key another member holds.
    let b_signer = t.colony.member(&b.id).signer;
    assert_eq!(
        t.exec(&a2, Action::RotateSigner(b_signer)),
        err(Error::SignerTaken)
    );
}

#[test]
fn sponsor_quota_is_enforced_per_day() {
    let t = setup_with_quota(3);
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&a, &t.xlm, 10 * XLM);
    for _ in 0..3 {
        assert_eq!(t.exec(&a, t.transfer(&a, &b, &t.xlm, XLM)), Ok(0));
    }
    assert_eq!(
        t.exec(&a, t.transfer(&a, &b, &t.xlm, XLM)),
        err(Error::QuotaExceeded)
    );
    assert_eq!(t.colony.quota_of(&a.id), (3, 3));
    // Another member has their own allowance.
    t.deposit(&b, &t.xlm, XLM);
    assert_eq!(t.exec(&b, t.transfer(&b, &a, &t.xlm, XLM)), Ok(0));
    // Next day it resets.
    t.advance(86_400);
    assert_eq!(t.exec(&a, t.transfer(&a, &b, &t.xlm, XLM)), Ok(0));

    // A member paying their own fees (not a sponsor relayer) is not counted.
    for _ in 0..3 {
        t.exec(&a, t.transfer(&a, &b, &t.xlm, XLM)).ok();
    }
    let self_payer = Address::generate(&t.env);
    let action = t.transfer(&a, &b, &t.xlm, XLM);
    let nonce = t.colony.member(&a.id).nonce;
    let vu = t.valid_until();
    let sig = a.sign(&t, a.id, nonce, vu, &action);
    assert_eq!(
        flatten(
            t.colony
                .try_execute(&self_payer, &a.id, &a.id, &nonce, &vu, &action, &sig)
        ),
        Ok(0)
    );
}

#[test]
fn external_payment_to_w_address_is_credited_once() {
    let t = setup();
    let a = t.join_ed(1);
    t.deposit(&a, &t.xlm, 5 * XLM);
    // A wallet pays the member's W-address directly: no colony code runs.
    let w = MuxedAddress::new(&t.id, a.id);
    t.token(&t.xlm).transfer(&t.funder, &w, &(2 * XLM));
    assert_eq!(sac_to_muxed_id(&t, &t.xlm), Some(a.id));
    assert_eq!(t.colony.balance(&a.id, &t.xlm), 5 * XLM);

    let tx_ref = BytesN::from_array(&t.env, &[7; 32]);
    t.colony.credit_external(&a.id, &t.xlm, &(2 * XLM), &tx_ref);
    assert_eq!(t.colony.balance(&a.id, &t.xlm), 7 * XLM);
    assert_eq!(
        t.colony
            .try_credit_external(&a.id, &t.xlm, &(2 * XLM), &tx_ref),
        Err(Ok(Error::AlreadyCredited))
    );
    // Can't credit money the colony doesn't hold.
    let other_ref = BytesN::from_array(&t.env, &[8; 32]);
    assert_eq!(
        t.colony.try_credit_external(&a.id, &t.xlm, &1, &other_ref),
        Err(Ok(Error::Undercollateralized))
    );
    assert_eq!(
        t.colony.stats().liabilities.get(0),
        Some(t.token(&t.xlm).balance(&t.id))
    );
}

#[test]
fn credit_external_needs_admin() {
    let t = setup();
    let a = t.join_ed(1);
    t.env.set_auths(&[]);
    let tx_ref = BytesN::from_array(&t.env, &[7; 32]);
    assert!(t
        .colony
        .try_credit_external(&a.id, &t.xlm, &XLM, &tx_ref)
        .is_err());
}

#[test]
fn events_name_the_members() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&a, &t.xlm, 2 * XLM);
    t.exec(&a, t.transfer(&a, &b, &t.xlm, XLM)).unwrap();
    let events = t.env.events().all().filter_by_contract(&t.id);
    let ContractEventBody::V0(body) = &events.events()[0].body;
    assert_eq!(
        body.topics[0],
        ScVal::Symbol("transferred".try_into().unwrap())
    );
    assert_eq!(body.topics[1], ScVal::U64(a.id));
    assert_eq!(body.topics[2], ScVal::U64(b.id));
}
