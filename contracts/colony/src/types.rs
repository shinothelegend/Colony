use soroban_sdk::{contracttype, Address, Bytes, BytesN, String};

/// The key a member signs intents with. Members have no Stellar account: the colony contract
/// verifies their signatures itself.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Signer {
    /// Raw Ed25519 public key (fallback demo accounts, scripts).
    Ed25519(BytesN<32>),
    /// WebAuthn passkey: uncompressed SEC1 P-256 public key (0x04 || x || y).
    Passkey(BytesN<65>),
}

/// A WebAuthn assertion over an intent hash.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PasskeySig {
    pub authenticator_data: Bytes,
    pub client_data_json: Bytes,
    /// Raw r || s, low-S normalized.
    pub signature: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Signature {
    Ed25519(BytesN<64>),
    Passkey(PasskeySig),
}

/// A member record. Keyed by `DataKey::Member(id)`: never by a muxed address (CAP-84 forbids
/// muxed addresses in storage keys). Balances, envelopes and stream lists live in their own
/// entries so that each write touches a small record.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Member {
    pub id: u64,
    pub signer: Signer,
    /// A member who may act for this one (family accounts).
    pub guardian: Option<u64>,
    /// Next intent nonce this member must sign.
    pub nonce: u64,
    pub joined_at: u64,
    pub joined_ledger: u32,
    pub sponsor: Address,
    /// Envelopes created so far; envelope ids are 0..envelope_count.
    pub envelope_count: u32,
}

/// A budget envelope: money set aside from the main balance, with a cap on spending per calendar
/// month (UTC, from the ledger's close time).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Envelope {
    pub id: u32,
    pub name: String,
    pub asset: Address,
    pub balance: i128,
    pub monthly_cap: i128,
    /// Calendar month index (year * 12 + month0) that `spent` belongs to.
    pub window: u32,
    pub spent: i128,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum StreamStatus {
    Active,
    Closed,
    Completed,
}

/// A payroll stream. The whole `escrow` leaves the sender's balance at open and accrues to the
/// recipient per second: accrued(t) = floor(monthly_rate * elapsed_s / SECONDS_PER_MONTH).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Stream {
    pub id: u64,
    pub from: u64,
    pub to: u64,
    pub asset: Address,
    pub monthly_rate: i128,
    pub start: u64,
    pub end: u64,
    pub escrow: i128,
    pub paid: i128,
    pub status: StreamStatus,
}

/// Live state of a stream for clients: what has accrued as of the current ledger.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct StreamView {
    pub stream: Stream,
    pub now: u64,
    pub accrued: i128,
    pub claimable: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Payee {
    Member(u64),
    External(Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct TransferArgs {
    pub to: u64,
    pub asset: Address,
    pub amount: i128,
    pub memo: String,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WithdrawArgs {
    pub asset: Address,
    pub amount: i128,
    pub to: Address,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CreateEnvelopeArgs {
    pub name: String,
    pub asset: Address,
    pub monthly_cap: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct EnvelopeAmountArgs {
    pub envelope: u32,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SpendArgs {
    pub envelope: u32,
    pub payee: Payee,
    pub amount: i128,
    pub memo: String,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OpenStreamArgs {
    pub to: u64,
    pub asset: Address,
    pub monthly_rate: i128,
    pub months: u32,
}

/// Everything a member can sign. Submitted by anyone (usually the sponsor relayer) through
/// `execute`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Action {
    Transfer(TransferArgs),
    Withdraw(WithdrawArgs),
    CreateEnvelope(CreateEnvelopeArgs),
    FundEnvelope(EnvelopeAmountArgs),
    DrainEnvelope(EnvelopeAmountArgs),
    SetEnvelopeCap(EnvelopeAmountArgs),
    SpendEnvelope(SpendArgs),
    OpenStream(OpenStreamArgs),
    CloseStream(u64),
    SetGuardian(Option<u64>),
    RotateSigner(Signer),
}

/// The exact value whose XDR is hashed and signed. Binding the network id and this contract's
/// address stops an intent from being replayed on another network or another deployment.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Intent {
    pub network_id: BytesN<32>,
    pub colony: Address,
    pub signer: u64,
    pub account: u64,
    pub nonce: u64,
    pub valid_until: u32,
    pub action: Action,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Stats {
    pub members: u64,
    pub streams: u64,
    pub assets: soroban_sdk::Vec<Address>,
    /// Sum of member, envelope and escrow balances per asset, same order as `assets`.
    pub liabilities: soroban_sdk::Vec<i128>,
}

/// One intent in an `execute_batch`.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SignedIntent {
    pub signer: u64,
    pub account: u64,
    pub nonce: u64,
    pub valid_until: u32,
    pub action: Action,
    pub signature: Signature,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct DepositItem {
    pub member_id: u64,
    pub amount: i128,
}
