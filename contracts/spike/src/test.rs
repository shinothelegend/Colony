#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::testutils::{Address as _, MuxedAddress as _};
use soroban_sdk::{token::StellarAssetClient, token::TokenClient, Address, Env, MuxedAddress};
use std::string::ToString;

fn setup() -> (Env, Address, SpikeClient<'static>, Address, Address) {
    let env = Env::default();
    env.mock_all_auths();
    let spike_id = env.register(Spike, ());
    let client = SpikeClient::new(&env, &spike_id);
    let admin = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(admin);
    let user = Address::generate(&env);
    StellarAssetClient::new(&env, &sac.address()).mint(&user, &1_000_0000000);
    (env, spike_id, client, sac.address(), user)
}

#[test]
fn w_address_round_trips() {
    let (env, spike_id, client, _, _) = setup();
    let w = MuxedAddress::new(&spike_id, 4213);
    let strkey = w.to_strkey().to_string();
    assert!(strkey.starts_with('W'), "{strkey}");
    // 1 version byte + 40-byte payload + 2-byte crc = 43 bytes -> 69 base32 chars
    assert_eq!(strkey.len(), 69);

    let (base, id, s) = client.inspect(&w);
    assert_eq!(base, spike_id);
    assert_eq!(id, Some(4213));
    assert_eq!(s.to_string(), strkey);

    // Parse back from the strkey.
    let parsed = MuxedAddress::from_str(&env, &strkey);
    assert_eq!(parsed.address(), spike_id);
    assert_eq!(parsed.id(), Some(4213));

    // A plain C address passes as a MuxedAddress with no id.
    let (_, plain_id, _) = client.inspect(&MuxedAddress::from(&spike_id));
    assert_eq!(plain_id, None);
}

#[test]
fn deposit_to_w_address_lands_in_one_balance() {
    let (env, spike_id, client, asset, user) = setup();
    let tok = TokenClient::new(&env, &asset);
    for id in [1u64, 2, 3] {
        let got = client.deposit(
            &asset,
            &user,
            &MuxedAddress::new(&spike_id, id),
            &10_0000000,
        );
        assert_eq!(got, id);
    }
    // Three "members", one on-chain balance.
    assert_eq!(tok.balance(&spike_id), 30_0000000);
    assert_eq!(tok.balance(&user), 970_0000000);
}

#[test]
fn deposit_rejects_foreign_or_unmuxed_target() {
    let (env, spike_id, client, asset, user) = setup();
    let other = env.register(Spike, ());
    assert_eq!(
        client.try_deposit(&asset, &user, &MuxedAddress::new(&other, 1), &1),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            SpikeError::NotThisContract as u32
        )))
    );
    assert_eq!(
        client.try_deposit(&asset, &user, &MuxedAddress::from(&spike_id), &1),
        Err(Ok(soroban_sdk::Error::from_contract_error(
            SpikeError::NotMuxed as u32
        )))
    );
}

// The host rejects a muxed storage key (CAP-84). The `try_` client form can't observe it here:
// SDK v30 testutils' post-call auth recorder fails on that error path, so assert the panic, and
// see the testnet run in docs/spike.md for the on-chain error.
#[test]
#[should_panic]
fn muxed_storage_key_is_rejected_by_host() {
    let env = Env::default();
    let spike_id = env.register(Spike, ());
    let client = SpikeClient::new(&env, &spike_id);
    client.store_by_muxed(&MuxedAddress::new(&spike_id, 7));
}

#[test]
fn plain_storage_key_is_allowed() {
    let env = Env::default();
    let spike_id = env.register(Spike, ());
    let client = SpikeClient::new(&env, &spike_id);
    client.store_by_muxed(&MuxedAddress::from(&spike_id));
}
