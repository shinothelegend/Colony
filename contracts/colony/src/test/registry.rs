use super::*;
use soroban_sdk::testutils::MuxedAddress as _;
use soroban_sdk::MuxedAddress;
use std::string::ToString;

#[test]
fn join_assigns_sequential_ids() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    let c = t.join_passkey(3);
    assert_eq!((a.id, b.id, c.id), (1, 2, 3));
    assert_eq!(t.colony.stats().members, 3);
    let m = t.colony.member(&b.id);
    assert_eq!(m.nonce, 0);
    assert_eq!(m.sponsor, t.relayer);
    assert_eq!(m.joined_at, START);
}

#[test]
fn join_requires_a_registered_relayer() {
    let t = setup();
    let stranger = Address::generate(&t.env);
    let key = ed25519_dalek::SigningKey::from_bytes(&[9; 32]);
    let signer = Signer::Ed25519(BytesN::from_array(&t.env, &key.verifying_key().to_bytes()));
    assert_eq!(
        t.colony.try_join(&stranger, &signer),
        Err(Ok(Error::NotRelayer))
    );
    // Once the admin adds it, the same address can sponsor.
    t.colony.set_relayer(&stranger, &true);
    assert_eq!(t.colony.join(&stranger, &signer), 1);
}

#[test]
fn join_requires_sponsor_signature() {
    let t = setup();
    let key = ed25519_dalek::SigningKey::from_bytes(&[9; 32]);
    let signer = Signer::Ed25519(BytesN::from_array(&t.env, &key.verifying_key().to_bytes()));
    t.env.set_auths(&[]);
    assert!(t.colony.try_join(&t.relayer, &signer).is_err());
}

#[test]
fn a_signer_belongs_to_one_member() {
    let t = setup();
    let a = t.join_ed(1);
    let key = ed25519_dalek::SigningKey::from_bytes(&[1; 32]);
    let signer = Signer::Ed25519(BytesN::from_array(&t.env, &key.verifying_key().to_bytes()));
    assert_eq!(t.colony.member_of(&signer), Some(a.id));
    assert_eq!(
        t.colony.try_join(&t.relayer, &signer),
        Err(Ok(Error::SignerTaken))
    );
}

#[test]
fn malformed_passkey_is_rejected() {
    let t = setup();
    let bad = Signer::Passkey(BytesN::from_array(&t.env, &[2u8; 65]));
    assert_eq!(
        t.colony.try_join(&t.relayer, &bad),
        Err(Ok(Error::InvalidSigner))
    );
}

#[test]
fn w_address_is_the_cap84_muxed_contract_address() {
    let t = setup();
    for _ in 0..3 {
        t.join_ed(t.colony.stats().members as u8 + 1);
    }
    for id in 1..=3u64 {
        let w = t.colony.w_address(&id).to_string();
        let expected = MuxedAddress::new(&t.id, id).to_strkey().to_string();
        assert_eq!(w, expected);
        assert!(w.starts_with('W'));
        assert_eq!(w.len(), 69);
        let parsed = MuxedAddress::from_str(&t.env, &w);
        assert_eq!(parsed.address(), t.id);
        assert_eq!(parsed.id(), Some(id));
    }
    assert_eq!(t.colony.try_w_address(&99), Err(Ok(Error::MemberNotFound)));
}

#[test]
fn large_member_ids_encode() {
    // The strkey encoder handles the full u64 range.
    let t = setup();
    let w = crate::codec::muxed_contract_strkey(
        &match t.id.to_payload() {
            Some(soroban_sdk::address_payload::AddressPayload::ContractIdHash(h)) => h.to_array(),
            _ => panic!("not a contract"),
        },
        u64::MAX,
    );
    let s = std::str::from_utf8(&w).unwrap();
    assert_eq!(
        s,
        MuxedAddress::new(&t.id, u64::MAX).to_strkey().to_string()
    );
}

#[test]
fn admin_calls_need_the_admin() {
    let t = setup();
    t.env.set_auths(&[]);
    assert!(t.colony.try_set_quota(&5).is_err());
    assert!(t.colony.try_set_relayer(&t.admin, &true).is_err());
    assert!(t.colony.try_add_asset(&Address::generate(&t.env)).is_err());
}

#[test]
fn stats_report_one_colony_many_members() {
    let t = setup();
    for s in 1..=20u8 {
        t.join_ed(s);
    }
    let stats = t.colony.stats();
    assert_eq!(stats.members, 20);
    assert_eq!(stats.assets.len(), 2);
    assert_eq!(stats.liabilities, vec![&t.env, 0i128, 0i128]);
}
