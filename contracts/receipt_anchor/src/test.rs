extern crate std;

use super::{Error, ReceiptAnchor, ReceiptAnchorClient};
use soroban_sdk::{
    testutils::{storage::Persistent as _, Address as _, Events as _, Ledger as _},
    vec, Address, BytesN, Env, IntoVal, Symbol,
};

const TTL: u32 = 1_000_000;

fn setup() -> (Env, Address, ReceiptAnchorClient<'static>) {
    let env = Env::default();
    // A network-like ledger: entries can live well past 1,000,000 ledgers.
    env.ledger().with_mut(|l| {
        l.sequence_number = 1_000;
        l.max_entry_ttl = 3_110_400;
    });
    let id = env.register(ReceiptAnchor, ());
    let client = ReceiptAnchorClient::new(&env, &id);
    (env, id, client)
}

fn hash(env: &Env, b: u8) -> BytesN<32> {
    BytesN::from_array(env, &[b; 32])
}

#[test]
fn anchor_without_auth_fails() {
    let (env, _id, client) = setup();
    let signer = Address::generate(&env);
    assert!(client.try_anchor(&signer, &hash(&env, 1)).is_err());
    assert!(!client.anchored(&signer, &hash(&env, 1)));
}

#[test]
fn anchor_emits_signer_and_hash_and_stores_the_pair() {
    let (env, id, client) = setup();
    env.mock_all_auths();
    let signer = Address::generate(&env);
    let h = hash(&env, 2);
    client.anchor(&signer, &h);

    // The signer, and only the signer, authorized this exact call.
    let auths = env.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, signer);

    assert_eq!(
        env.events().all(),
        vec![
            &env,
            (
                id.clone(),
                (Symbol::new(&env, "anchor"), signer.clone()).into_val(&env),
                h.into_val(&env)
            )
        ]
    );
    assert!(client.anchored(&signer, &h));
    assert!(!client.anchored(&signer, &hash(&env, 3)));
    assert!(!client.anchored(&Address::generate(&env), &h));
}

#[test]
fn the_same_signer_anchoring_the_same_hash_twice_fails_with_already_anchored() {
    let (env, _id, client) = setup();
    env.mock_all_auths();
    let signer = Address::generate(&env);
    let h = hash(&env, 4);
    client.anchor(&signer, &h);
    assert_eq!(client.try_anchor(&signer, &h), Err(Ok(Error::AlreadyAnchored)));
    assert!(client.anchored(&signer, &h));
}

#[test]
fn a_third_party_anchoring_the_same_hash_under_its_own_address_does_not_block_the_real_signer() {
    let (env, _id, client) = setup();
    env.mock_all_auths();
    let signer = Address::generate(&env);
    let squatter = Address::generate(&env);
    let h = hash(&env, 6);
    // The squatter sees the hash first and anchors it under its own address.
    client.anchor(&squatter, &h);
    client.anchor(&signer, &h);
    assert!(client.anchored(&signer, &h));
    assert!(client.anchored(&squatter, &h));
}

#[test]
fn the_stored_entry_ttl_is_at_least_1_000_000_ledgers() {
    let (env, id, client) = setup();
    env.mock_all_auths();
    let h = hash(&env, 5);
    let signer = Address::generate(&env);
    client.anchor(&signer, &h);
    let ttl = env.as_contract(&id, || env.storage().persistent().get_ttl(&(signer.clone(), h.clone())));
    assert!(ttl >= TTL, "entry ttl {ttl}");
}
