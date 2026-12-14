//! Groth16 verification over BN254, taken from the bn254_verifier example of
//! stellar/soroban-examples (commit 53536cff). Here the key is the one fixed at construction.

use crate::{DataKey, Proof, VerificationKey};
use soroban_sdk::{crypto::bn254::Bn254Fr, BytesN, Env, Vec, U256};

/// BN254 scalar field order r, big-endian.
pub const FIELD_ORDER: [u8; 32] = [
    0x30, 0x64, 0x4e, 0x72, 0xe1, 0x31, 0xa0, 0x29, 0xb8, 0x50, 0x45, 0xb6, 0x81, 0x81, 0x58, 0x5d,
    0x28, 0x33, 0xe8, 0x48, 0x79, 0xb9, 0x70, 0x91, 0x43, 0xe1, 0xf5, 0x93, 0xf0, 0x00, 0x00, 0x01,
];

/// True when the 32 big-endian bytes are a field element below r. The SDK reduces modulo r when it
/// builds a `Bn254Fr`, so without this check `n` and `n + r` would verify as the same nullifier.
pub fn is_canonical(value: &BytesN<32>) -> bool {
    value.to_array() < FIELD_ORDER
}

pub fn verify(env: &Env, vk: &VerificationKey, proof: &Proof, inputs: &Vec<Bn254Fr>) -> bool {
    if inputs.len() + 1 != vk.ic.len() {
        return false;
    }
    let bn = env.crypto().bn254();
    let mut vk_x = vk.ic.get(0).unwrap();
    for (signal, point) in inputs.iter().zip(vk.ic.iter().skip(1)) {
        let term = bn.g1_mul(&point, &signal);
        vk_x = bn.g1_add(&vk_x, &term);
    }
    let neg_a = -proof.a.clone();
    let lhs = soroban_sdk::vec![env, neg_a, vk.alpha.clone(), vk_x, proof.c.clone()];
    let rhs = soroban_sdk::vec![env, proof.b.clone(), vk.beta.clone(), vk.gamma.clone(), vk.delta.clone()];
    bn.pairing_check(lhs, rhs)
}

/// Public inputs in the circuit's order: root, equipo, mascara, fechaControl, contexto, nullifier.
pub fn public_inputs(
    env: &Env,
    root: &BytesN<32>,
    equipo: u32,
    mascara: u32,
    fecha: u32,
    contexto: &BytesN<32>,
    nullifier: &BytesN<32>,
) -> Vec<Bn254Fr> {
    let small = |x: u32| Bn254Fr::from_u256(U256::from_u32(env, x));
    soroban_sdk::vec![
        env,
        Bn254Fr::from_bytes(root.clone()),
        small(equipo),
        small(mascara),
        small(fecha),
        Bn254Fr::from_bytes(contexto.clone()),
        Bn254Fr::from_bytes(nullifier.clone()),
    ]
}

/// Verifies against the key stored by the constructor.
pub fn verify_with_stored_key(env: &Env, proof: &Proof, inputs: &Vec<Bn254Fr>) -> bool {
    let vk: VerificationKey = env.storage().instance().get(&DataKey::Vk).unwrap();
    verify(env, &vk, proof, inputs)
}
