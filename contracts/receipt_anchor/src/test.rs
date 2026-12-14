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
    assert_eq!(client.anchored(&hash(&env, 1)), None);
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
    assert_eq!(client.anchored(&h), Some(signer));
    assert_eq!(client.anchored(&hash(&env, 3)), None);
}

#[test]
fn anchoring_the_same_hash_twice_fails_with_already_anchored() {
    let (env, _id, client) = setup();
    env.mock_all_auths();
    let first = Address::generate(&env);
    let second = Address::generate(&env);
    let h = hash(&env, 4);
    client.anchor(&first, &h);
    assert_eq!(client.try_anchor(&second, &h), Err(Ok(Error::AlreadyAnchored)));
    assert_eq!(client.anchored(&h), Some(first));
}

#[test]
fn the_stored_entry_ttl_is_at_least_1_000_000_ledgers() {
    let (env, id, client) = setup();
    env.mock_all_auths();
    let h = hash(&env, 5);
    client.anchor(&Address::generate(&env), &h);
    let ttl = env.as_contract(&id, || env.storage().persistent().get_ttl(&h));
    assert!(ttl >= TTL, "entry ttl {ttl}");
}
