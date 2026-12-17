use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    MemberNotFound = 1,
    InsufficientBalance = 2,
    EnvelopeCapExceeded = 3,
    StreamNotActive = 4,
    NotAuthorized = 5,
    AssetNotSupported = 6,
    InvalidAmount = 7,
    BadNonce = 8,
    IntentExpired = 9,
    QuotaExceeded = 10,
    NotRelayer = 11,
    SignerTaken = 12,
    EnvelopeNotFound = 13,
    TooManyEnvelopes = 14,
    StreamNotFound = 15,
    InvalidStream = 16,
    TooManyStreams = 17,
    AlreadyCredited = 18,
    Undercollateralized = 19,
    InvalidPasskey = 20,
    SelfPayment = 21,
    MemoTooLong = 22,
    NotGuardian = 23,
    Overflow = 24,
    InvalidName = 25,
    InvalidSigner = 26,
    ContractIdUnavailable = 27,
    BatchSize = 28,
}
