//! The credential registry: one current Merkle root per issuer and a revocation bit per leaf index.

use crate::{DataKey, Error, TTL};
use soroban_sdk::{contractclient, Address, BytesN, Env};

#[contractclient(name = "AnchorClient")]
pub trait AnchorApi {
    fn anchor(env: Env, signer: Address, receipt_hash: BytesN<32>);
}

pub fn root(env: &Env, issuer: &Address) -> Option<BytesN<32>> {
    env.storage().persistent().get(&DataKey::Root(issuer.clone()))
}

fn set_root(env: &Env, issuer: &Address, new_root: &BytesN<32>) {
    let key = DataKey::Root(issuer.clone());
    env.storage().persistent().set(&key, new_root);
    env.storage().persistent().extend_ttl(&key, TTL, TTL);
}

/// The issuer authorizes once; the same authorization covers the nested anchor() call.
pub fn issue(env: &Env, issuer: Address, new_root: BytesN<32>, receipt_hash: BytesN<32>) {
    issuer.require_auth();
    let anchor: Address = env.storage().instance().get(&DataKey::Anchor).unwrap();
    AnchorClient::new(env, &anchor).anchor(&issuer, &receipt_hash);
    set_root(env, &issuer, &new_root);
}

/// Marks the bit and publishes the root without that leaf, in the same call.
pub fn revoke(env: &Env, issuer: Address, index: u32, new_root: BytesN<32>) -> Result<(), Error> {
    issuer.require_auth();
    if root(env, &issuer).is_none() {
        return Err(Error::NoRoot);
    }
    let key = DataKey::Revoked(issuer.clone(), index);
    env.storage().persistent().set(&key, &true);
    env.storage().persistent().extend_ttl(&key, TTL, TTL);
    set_root(env, &issuer, &new_root);
    Ok(())
}

pub fn is_revoked(env: &Env, issuer: Address, index: u32) -> bool {
    env.storage().persistent().get(&DataKey::Revoked(issuer, index)).unwrap_or(false)
}

#[cfg(test)]
pub fn keys(_env: &Env, issuer: &Address, index: u32) -> std::vec::Vec<DataKey> {
    std::vec![DataKey::Root(issuer.clone()), DataKey::Revoked(issuer.clone(), index)]
}
