//! Every state change emits one of these. The indexer and the frontend run off them.
use soroban_sdk::{contractevent, Address, BytesN, String};

use crate::types::Payee;

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct MemberJoined {
    #[topic]
    pub member_id: u64,
    pub sponsor: Address,
    /// 0 = Ed25519, 1 = passkey.
    pub signer_kind: u32,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Deposited {
    #[topic]
    pub member_id: u64,
    pub asset: Address,
    pub from: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExternalCredited {
    #[topic]
    pub member_id: u64,
    pub asset: Address,
    pub amount: i128,
    pub tx_ref: BytesN<32>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Withdrawn {
    #[topic]
    pub member_id: u64,
    pub asset: Address,
    pub to: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Transferred {
    #[topic]
    pub from: u64,
    #[topic]
    pub to: u64,
    pub asset: Address,
    pub amount: i128,
    pub memo: String,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EnvelopeCreated {
    #[topic]
    pub member_id: u64,
    pub envelope: u32,
    pub name: String,
    pub asset: Address,
    pub monthly_cap: i128,
}

/// Money moved between the main balance and an envelope: positive `amount` funds, negative drains.
#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EnvelopeMoved {
    #[topic]
    pub member_id: u64,
    pub envelope: u32,
    pub amount: i128,
    pub balance: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EnvelopeCapSet {
    #[topic]
    pub member_id: u64,
    pub envelope: u32,
    pub monthly_cap: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EnvelopeSpent {
    #[topic]
    pub member_id: u64,
    pub envelope: u32,
    pub payee: Payee,
    pub amount: i128,
    pub memo: String,
    pub spent_in_window: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StreamOpened {
    #[topic]
    pub stream_id: u64,
    pub from: u64,
    pub to: u64,
    pub asset: Address,
    pub monthly_rate: i128,
    pub start: u64,
    pub end: u64,
    pub escrow: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StreamTicked {
    #[topic]
    pub stream_id: u64,
    pub to: u64,
    pub amount: i128,
    pub paid: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StreamClosed {
    #[topic]
    pub stream_id: u64,
    pub paid: i128,
    pub refunded: i128,
    /// true when the stream ran its full term, false when the sender closed it early.
    pub completed: bool,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct GuardianSet {
    #[topic]
    pub member_id: u64,
    pub guardian: Option<u64>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SignerRotated {
    #[topic]
    pub member_id: u64,
    pub signer_kind: u32,
}
