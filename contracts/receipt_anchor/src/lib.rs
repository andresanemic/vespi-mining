#![no_std]
//! Receipt anchor: the signer authorizes, the contract stores receipt hash -> signer and emits an event.
//! The stored pair is the same one the event carries, so an anchor can be read after the RPC drops events.

use soroban_sdk::{contract, contracterror, contractevent, contractimpl, Address, BytesN, Env};

/// Lifetime, in ledgers, given to the instance, the code and every stored pair (about 58 days).
pub const TTL: u32 = 1_000_000;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    AlreadyAnchored = 1,
}

#[contractevent(topics = ["anchor"], data_format = "single-value")]
pub struct Anchored {
    #[topic]
    pub signer: Address,
    pub receipt_hash: BytesN<32>,
}

#[contract]
pub struct ReceiptAnchor;

#[contractimpl]
impl ReceiptAnchor {
    /// The signer authorizes; the pair (receipt_hash, signer) is stored and emitted. A hash anchors once.
    pub fn anchor(env: Env, signer: Address, receipt_hash: BytesN<32>) -> Result<(), Error> {
        signer.require_auth();
        let store = env.storage().persistent();
        if store.has(&receipt_hash) {
            return Err(Error::AlreadyAnchored);
        }
        store.set(&receipt_hash, &signer);
        store.extend_ttl(&receipt_hash, TTL, TTL);
        env.storage().instance().extend_ttl(TTL / 2, TTL);
        Anchored { signer, receipt_hash }.publish(&env);
        Ok(())
    }

    /// The wallet that anchored this receipt hash, if any.
    pub fn anchored(env: Env, receipt_hash: BytesN<32>) -> Option<Address> {
        env.storage().persistent().get(&receipt_hash)
    }
}

#[cfg(test)]
mod test;
