#![no_std]
//! Receipt anchor: the signer authorizes, the contract stores the pair (signer, receipt hash) and emits it.
//! The stored pair is the one the event carries, so an anchor can be read after the RPC drops events.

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
    /// The signer authorizes; the pair (signer, receipt_hash) is stored and emitted. Each pair anchors
    /// once. Keying by the pair means nobody can block a signer by anchoring its hash first.
    pub fn anchor(env: Env, signer: Address, receipt_hash: BytesN<32>) -> Result<(), Error> {
        signer.require_auth();
        let store = env.storage().persistent();
        let key = (signer.clone(), receipt_hash.clone());
        if store.has(&key) {
            return Err(Error::AlreadyAnchored);
        }
        store.set(&key, &true);
        store.extend_ttl(&key, TTL, TTL);
        env.storage().instance().extend_ttl(TTL / 2, TTL);
        Anchored { signer, receipt_hash }.publish(&env);
        Ok(())
    }

    /// Whether this signer anchored this receipt hash.
    pub fn anchored(env: Env, signer: Address, receipt_hash: BytesN<32>) -> bool {
        env.storage().persistent().has(&(signer, receipt_hash))
    }
}

#[cfg(test)]
mod test;
