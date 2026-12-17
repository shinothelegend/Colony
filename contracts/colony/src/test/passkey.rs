use super::*;

fn submit(
    t: &T,
    m: &Member,
    action: &Action,
    o: &PasskeyOpts,
) -> Result<u64, Result<Error, soroban_sdk::InvokeError>> {
    let nonce = t.colony.member(&m.id).nonce;
    let vu = t.valid_until();
    let hash = t.colony.intent_hash(&m.id, &m.id, &nonce, &vu, action);
    let sig = m.sign_hash(&t.env, &hash.to_array(), o);
    flatten(
        t.colony
            .try_execute(&t.relayer, &m.id, &m.id, &nonce, &vu, action, &sig),
    )
}

#[test]
fn passkey_member_joins_and_pays() {
    let t = setup();
    let p = t.join_passkey(7);
    let b = t.join_ed(2);
    t.deposit(&p, &t.xlm, 10 * XLM);
    assert_eq!(t.exec(&p, t.transfer(&p, &b, &t.xlm, 3 * XLM)), Ok(0));
    assert_eq!(t.colony.balance(&b.id, &t.xlm), 3 * XLM);
    assert_eq!(t.colony.member(&p.id).nonce, 1);
}

#[test]
fn passkey_challenge_must_be_the_intent() {
    let t = setup();
    let p = t.join_passkey(7);
    let b = t.join_ed(2);
    t.deposit(&p, &t.xlm, 10 * XLM);
    let small = t.transfer(&p, &b, &t.xlm, XLM);
    let big = t.transfer(&p, &b, &t.xlm, 10 * XLM);
    let vu = t.valid_until();
    let hash = t.colony.intent_hash(&p.id, &p.id, &0, &vu, &small);
    let sig = p.sign_hash(&t.env, &hash.to_array(), &PASSKEY_OK);
    // A valid assertion, but for a different intent.
    assert_eq!(
        flatten(
            t.colony
                .try_execute(&t.relayer, &p.id, &p.id, &0, &vu, &big, &sig)
        ),
        err(Error::InvalidPasskey)
    );
}

#[test]
fn passkey_from_another_site_is_rejected() {
    let t = setup();
    let p = t.join_passkey(7);
    let b = t.join_ed(2);
    t.deposit(&p, &t.xlm, 10 * XLM);
    let phish = PasskeyOpts {
        rp: "colony-bank.evil",
        ..PASSKEY_OK
    };
    assert_eq!(
        submit(&t, &p, &t.transfer(&p, &b, &t.xlm, XLM), &phish),
        err(Error::InvalidPasskey)
    );
    // The admin can allow another relying party (e.g. the deployed site's domain).
    t.colony.set_rp(&rp_hash(&t.env, "colony-bank.evil"), &true);
    assert_eq!(
        submit(&t, &p, &t.transfer(&p, &b, &t.xlm, XLM), &phish),
        Ok(0)
    );
}

#[test]
fn passkey_needs_user_presence_and_get_type() {
    let t = setup();
    let p = t.join_passkey(7);
    let b = t.join_ed(2);
    t.deposit(&p, &t.xlm, 10 * XLM);
    let absent = PasskeyOpts {
        flags: 0x04,
        ..PASSKEY_OK
    };
    assert_eq!(
        submit(&t, &p, &t.transfer(&p, &b, &t.xlm, XLM), &absent),
        err(Error::InvalidPasskey)
    );
    let create = PasskeyOpts {
        ty: "webauthn.create",
        ..PASSKEY_OK
    };
    assert_eq!(
        submit(&t, &p, &t.transfer(&p, &b, &t.xlm, XLM), &create),
        err(Error::InvalidPasskey)
    );
}

#[test]
fn another_passkey_cannot_sign_for_the_member() {
    let t = setup();
    let p = t.join_passkey(7);
    let q = t.join_passkey(8);
    t.deposit(&p, &t.xlm, 10 * XLM);
    let action = t.transfer(&p, &q, &t.xlm, XLM);
    let vu = t.valid_until();
    let hash = t.colony.intent_hash(&p.id, &p.id, &0, &vu, &action);
    let sig = q.sign_hash(&t.env, &hash.to_array(), &PASSKEY_OK);
    assert!(t
        .colony
        .try_execute(&t.relayer, &p.id, &p.id, &0, &vu, &action, &sig)
        .is_err());
    assert_eq!(t.colony.balance(&p.id, &t.xlm), 10 * XLM);
}
