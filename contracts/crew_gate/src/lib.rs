#![no_std]
//! CrewGate: the credential registry (roots and revocation bits per issuer), the Groth16 verifier
//! for the Vigencia(10) circuit, the monthly crew periods that approve a Trustless Work milestone,
//! and the read-only gate check. The verification key enters only through the constructor.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error,
    crypto::bn254::{Bn254G1Affine, Bn254G2Affine},
    Address, BytesN, Env, String, Vec,
};

pub mod context;
pub mod escrow_client;
pub mod period;
pub mod registry;
pub mod verifier;

#[cfg(test)]
extern crate std;

#[cfg(test)]
mod test;

/// Lifetime, in ledgers, given to the instance, the code and every persistent entry (about 58 days).
pub const TTL: u32 = 1_000_000;

/// Public inputs of Vigencia(10): root, equipo, mascara, fechaControl, contexto, nullifier.
pub const PUBLIC_INPUTS: u32 = 6;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NoRoot = 1,
    NotSoleApprover = 2,
    OwnerCannotRelease = 3,
    PeriodExists = 4,
    NullifierOutOfRange = 5,
    NullifierUsed = 6,
    InvalidProof = 7,
    Incomplete = 8,
    AlreadyApproved = 9,
    NoPeriod = 10,
    InvalidPeriod = 11,
    MalformedKey = 12,
    AlreadyAnchored = 13,
    EscrowRefused = 14,
    NotAnEscrow = 15,
}

#[contracttype]
#[derive(Clone)]
pub struct VerificationKey {
    pub alpha: Bn254G1Affine,
    pub beta: Bn254G2Affine,
    pub gamma: Bn254G2Affine,
    pub delta: Bn254G2Affine,
    pub ic: Vec<Bn254G1Affine>,
}

#[contracttype]
#[derive(Clone)]
pub struct Proof {
    pub a: Bn254G1Affine,
    pub b: Bn254G2Affine,
    pub c: Bn254G1Affine,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Period {
    pub issuer: Address,
    pub equipo: u32,
    pub mascara: u32,
    pub fecha_control: u32,
    pub cupos: u32,
    pub count: u32,
    pub approved: bool,
    pub escrow: Address,
    pub hito: u32,
}

/// Storage keys. Instance: Vk, Anchor, NextPeriod. Persistent: everything else.
#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Vk,
    Anchor,
    NextPeriod,
    Root(Address),
    Revoked(Address, u32),
    Period(u64),
    PeriodOf(Address, u32),
    Nullifier(u64, BytesN<32>),
}

#[contract]
pub struct CrewGate;

#[contractimpl]
impl CrewGate {
    /// The verification key and the receipt_anchor address are fixed here, once, at deployment.
    pub fn __constructor(env: Env, vk: VerificationKey, anchor: Address) {
        if vk.ic.len() != PUBLIC_INPUTS + 1 {
            panic_with_error!(&env, Error::MalformedKey);
        }
        let s = env.storage().instance();
        s.set(&DataKey::Vk, &vk);
        s.set(&DataKey::Anchor, &anchor);
        s.set(&DataKey::NextPeriod, &1u64);
        s.extend_ttl(TTL, TTL);
    }

    // Registry ------------------------------------------------------------------------------

    /// Publishes the issuer's new root and anchors the validation receipt, under one authorization.
    pub fn issue(env: Env, issuer: Address, new_root: BytesN<32>, receipt_hash: BytesN<32>) -> Result<(), Error> {
        registry::issue(&env, issuer, new_root, receipt_hash)?;
        bump(&env);
        Ok(())
    }

    /// Sets the revocation bit of `index` and replaces the root, atomically.
    pub fn revoke(env: Env, issuer: Address, index: u32, new_root: BytesN<32>) -> Result<(), Error> {
        registry::revoke(&env, issuer, index, new_root)?;
        bump(&env);
        Ok(())
    }

    pub fn current_root(env: Env, issuer: Address) -> Option<BytesN<32>> {
        registry::root(&env, &issuer)
    }

    pub fn is_revoked(env: Env, issuer: Address, index: u32) -> bool {
        registry::is_revoked(&env, issuer, index)
    }

    // Payment -------------------------------------------------------------------------------

    /// Opens a period on an escrow whose sole approver is this contract and that `owner` can release.
    /// One period per escrow and milestone. Period ids start at 1.
    #[allow(clippy::too_many_arguments)]
    pub fn open_period(
        env: Env,
        owner: Address,
        issuer: Address,
        equipo: u32,
        mascara: u32,
        fecha_control: u32,
        cupos: u32,
        escrow: Address,
        hito: u32,
    ) -> Result<u64, Error> {
        let id = period::open(&env, owner, issuer, equipo, mascara, fecha_control, cupos, escrow, hito)?;
        bump(&env);
        Ok(id)
    }

    pub fn period(env: Env, id: u64) -> Result<Period, Error> {
        period::get(&env, id)
    }

    /// Verifies the proof against the period and the issuer's current root; returns the new count.
    pub fn submit(env: Env, period: u64, proof: Proof, nullifier: BytesN<32>) -> Result<u32, Error> {
        let count = period::submit(&env, period, proof, nullifier)?;
        bump(&env);
        Ok(count)
    }

    pub fn is_complete(env: Env, period: u64) -> Result<bool, Error> {
        period::is_complete(&env, period)
    }

    /// Approves the period's milestone on the escrow once every slot is filled. Anyone may call it.
    pub fn approve(env: Env, period: u64) -> Result<(), Error> {
        period::approve(&env, period)?;
        bump(&env);
        Ok(())
    }

    // Gate ----------------------------------------------------------------------------------

    /// Read-only: true only for a valid proof on the issuer's current root for this gate and date.
    #[allow(clippy::too_many_arguments)]
    pub fn check(
        env: Env,
        issuer: Address,
        gate: String,
        equipo: u32,
        mascara: u32,
        fecha: u32,
        proof: Proof,
        nullifier: BytesN<32>,
    ) -> bool {
        if !verifier::is_canonical(&nullifier) {
            return false;
        }
        let Some(root) = registry::root(&env, &issuer) else {
            return false;
        };
        let contexto = context::gate(&env, &gate, fecha);
        let inputs = verifier::public_inputs(&env, &root, equipo, mascara, fecha, &contexto, &nullifier);
        verifier::verify_with_stored_key(&env, &proof, &inputs)
    }

    // Contexts ------------------------------------------------------------------------------

    pub fn period_context(env: Env, period: u64) -> BytesN<32> {
        context::period(&env, period)
    }

    pub fn gate_context(env: Env, gate: String, fecha: u32) -> BytesN<32> {
        context::gate(&env, &gate, fecha)
    }
}

/// Keeps the instance and the code alive: back to TTL whenever they drop below half of it.
fn bump(env: &Env) {
    env.storage().instance().extend_ttl(TTL / 2, TTL);
}
