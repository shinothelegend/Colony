use super::*;
use crate::{DepositItem, SignedIntent, MAX_BATCH_JOIN};
use soroban_sdk::testutils::Events as _;
use soroban_sdk::xdr::{ContractEventBody, ScVal};
use soroban_sdk::Vec;

fn ed_signer(env: &Env, seed: u32) -> (ed25519_dalek::SigningKey, Signer) {
    let mut bytes = [7u8; 32];
    bytes[..4].copy_from_slice(&seed.to_be_bytes());
    let key = ed25519_dalek::SigningKey::from_bytes(&bytes);
    let signer = Signer::Ed25519(BytesN::from_array(env, &key.verifying_key().to_bytes()));
    (key, signer)
}

#[test]
fn join_batch_gives_each_member_an_id_and_event() {
    let t = setup();
    t.join_ed(1);
    let mut signers = Vec::new(&t.env);
    for i in 0..MAX_BATCH_JOIN {
        signers.push_back(ed_signer(&t.env, i).1);
    }
    let ids = t.colony.join_batch(&t.relayer, &signers);
    assert_eq!(ids.len(), MAX_BATCH_JOIN);
    assert_eq!(ids.get(0), Some(2));
    assert_eq!(ids.get(MAX_BATCH_JOIN - 1), Some(MAX_BATCH_JOIN as u64 + 1));
    let joined = t
        .env
        .events()
        .all()
        .filter_by_contract(&t.id)
        .events()
        .iter()
        .filter(|e| {
            let ContractEventBody::V0(b) = &e.body;
            b.topics[0] == ScVal::Symbol("member_joined".try_into().unwrap())
        })
        .count();
    assert_eq!(joined, MAX_BATCH_JOIN as usize);
    assert_eq!(t.colony.stats().members, MAX_BATCH_JOIN as u64 + 1);
    assert_eq!(t.colony.member_of(&ed_signer(&t.env, 3).1), Some(5));
}

#[test]
fn batch_sizes_are_bounded() {
    let t = setup();
    assert_eq!(
        t.colony.try_join_batch(&t.relayer, &Vec::new(&t.env)),
        Err(Ok(Error::BatchSize))
    );
    let mut signers = Vec::new(&t.env);
    for i in 0..=MAX_BATCH_JOIN {
        signers.push_back(ed_signer(&t.env, i).1);
    }
    assert_eq!(
        t.colony.try_join_batch(&t.relayer, &signers),
        Err(Ok(Error::BatchSize))
    );
    let stranger = Address::generate(&t.env);
    let mut one = Vec::new(&t.env);
    one.push_back(ed_signer(&t.env, 1).1);
    assert_eq!(
        t.colony.try_join_batch(&stranger, &one),
        Err(Ok(Error::NotRelayer))
    );
}

#[test]
fn join_batch_is_atomic() {
    let t = setup();
    let mut signers = Vec::new(&t.env);
    signers.push_back(ed_signer(&t.env, 1).1);
    signers.push_back(ed_signer(&t.env, 1).1); // duplicate
    assert_eq!(
        t.colony.try_join_batch(&t.relayer, &signers),
        Err(Ok(Error::SignerTaken))
    );
    assert_eq!(t.colony.stats().members, 0);
}

#[test]
fn deposit_batch_routes_each_transfer_to_its_member() {
    let t = setup();
    let members: std::vec::Vec<Member> = (1..=5).map(|s| t.join_ed(s)).collect();
    let mut items = Vec::new(&t.env);
    for (i, m) in members.iter().enumerate() {
        items.push_back(DepositItem {
            member_id: m.id,
            amount: (i as i128 + 1) * XLM,
        });
    }
    t.colony.deposit_batch(&t.funder, &t.xlm, &items);
    // One SAC transfer event per member, each tagged with that member's id.
    let mut muxed = std::vec::Vec::new();
    for e in t.env.events().all().filter_by_contract(&t.xlm).events() {
        let ContractEventBody::V0(b) = &e.body;
        if let ScVal::Map(Some(map)) = &b.data {
            for entry in map.iter() {
                if entry.key == ScVal::Symbol("to_muxed_id".try_into().unwrap()) {
                    if let ScVal::U64(id) = entry.val {
                        muxed.push(id);
                    }
                }
            }
        }
    }
    assert_eq!(muxed, std::vec![1, 2, 3, 4, 5]);
    for (i, m) in members.iter().enumerate() {
        assert_eq!(t.colony.balance(&m.id, &t.xlm), (i as i128 + 1) * XLM);
    }
    assert_eq!(t.token(&t.xlm).balance(&t.id), 15 * XLM);
    assert_eq!(t.colony.stats().liabilities.get(0), Some(15 * XLM));
}

fn signed(t: &T, m: &Member, nonce: u64, action: Action) -> SignedIntent {
    let vu = t.valid_until();
    SignedIntent {
        signer: m.id,
        account: m.id,
        nonce,
        valid_until: vu,
        signature: m.sign(t, m.id, nonce, vu, &action),
        action,
    }
}

#[test]
fn execute_batch_runs_many_members_intents() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    let c = t.join_passkey(3);
    t.deposit(&a, &t.xlm, 10 * XLM);
    t.deposit(&b, &t.xlm, 10 * XLM);
    let mut intents = Vec::new(&t.env);
    intents.push_back(signed(&t, &a, 0, t.transfer(&a, &c, &t.xlm, XLM)));
    intents.push_back(signed(&t, &b, 0, t.transfer(&b, &c, &t.xlm, 2 * XLM)));
    // a's second intent in the same batch uses the next nonce.
    intents.push_back(signed(&t, &a, 1, t.transfer(&a, &b, &t.xlm, 3 * XLM)));
    let out = t.colony.execute_batch(&t.relayer, &intents);
    assert_eq!(out.len(), 3);
    assert_eq!(t.colony.balance(&c.id, &t.xlm), 3 * XLM);
    assert_eq!(t.colony.balance(&a.id, &t.xlm), 6 * XLM);
    assert_eq!(t.colony.balance(&b.id, &t.xlm), 11 * XLM);
    assert_eq!(t.colony.member(&a.id).nonce, 2);
    assert_eq!(t.colony.quota_of(&a.id).0, 2);
}

#[test]
fn execute_batch_is_all_or_nothing() {
    let t = setup();
    let a = t.join_ed(1);
    let b = t.join_ed(2);
    t.deposit(&a, &t.xlm, 10 * XLM);
    let mut intents = Vec::new(&t.env);
    intents.push_back(signed(&t, &a, 0, t.transfer(&a, &b, &t.xlm, XLM)));
    // b only has the 1 XLM a just sent it.
    intents.push_back(signed(&t, &b, 0, t.transfer(&b, &a, &t.xlm, 2 * XLM)));
    assert_eq!(
        t.colony.try_execute_batch(&t.relayer, &intents),
        Err(Ok(Error::InsufficientBalance))
    );
    assert_eq!(t.colony.balance(&a.id, &t.xlm), 10 * XLM);
    assert_eq!(t.colony.member(&a.id).nonce, 0);
}
