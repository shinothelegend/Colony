//! Phase 0 spike: prove the CAP-84 muxed-contract-address path end to end.
//!
//! What it checks:
//! 1. A contract can receive a `W...` muxed contract address as a `MuxedAddress` argument and read
//!    its parts (`address()` is this contract's `C...`, `id()` is the member id).
//! 2. A SAC `transfer` whose destination is this contract's W-address lands in the contract's single
//!    balance and the SAC event carries `to_muxed_id`.
//! 3. Storing a muxed address as a storage key is rejected by the host (CAP-84), so Colony must key
//!    state by `u64` member id.
#![no_std]
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, panic_with_error, token, Address, Env,
    MuxedAddress, String,
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum SpikeError {
    NotThisContract = 1,
    NotMuxed = 2,
    BadAmount = 3,
}

/// Emitted by the spike next to the SAC's own transfer event.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MemberDeposit {
    #[topic]
    pub member_id: u64,
    pub from: Address,
    pub asset: Address,
    pub amount: i128,
}

#[contract]
pub struct Spike;

#[contractimpl]
impl Spike {
    /// Returns the parts of a muxed address: base address, mux id, and its strkey.
    pub fn inspect(_env: Env, addr: MuxedAddress) -> (Address, Option<u64>, String) {
        (addr.address(), addr.id(), addr.to_strkey())
    }

    /// Moves `amount` of `asset` from `from` to `to`, which must be this contract's W-address.
    /// Returns the member id carried by `to`.
    pub fn deposit(env: Env, asset: Address, from: Address, to: MuxedAddress, amount: i128) -> u64 {
        from.require_auth();
        if amount <= 0 {
            panic_with_error!(&env, SpikeError::BadAmount);
        }
        if to.address() != env.current_contract_address() {
            panic_with_error!(&env, SpikeError::NotThisContract);
        }
        let member_id = match to.id() {
            Some(id) => id,
            None => panic_with_error!(&env, SpikeError::NotMuxed),
        };
        token::TokenClient::new(&env, &asset).transfer(&from, &to, &amount);
        MemberDeposit {
            member_id,
            from,
            asset,
            amount,
        }
        .publish(&env);
        member_id
    }

    /// Deliberately breaks the CAP-84 rule: uses a muxed address as a storage key.
    /// The host must reject this when `key` is muxed.
    pub fn store_by_muxed(env: Env, key: MuxedAddress) {
        env.storage().temporary().set(&key, &1u32);
    }
}

#[cfg(test)]
mod test;
