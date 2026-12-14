//! Monthly crew periods: slots that only valid, distinct proofs fill, and the milestone approval.

use crate::escrow_client::EscrowClient;
use crate::{context, registry, verifier, DataKey, Error, Period, Proof, TTL};
use soroban_sdk::{vec, Address, Bytes, BytesN, Env};

fn save(env: &Env, id: &BytesN<32>, p: &Period) {
    let key = DataKey::Period(id.clone());
    env.storage().persistent().set(&key, p);
    env.storage().persistent().extend_ttl(&key, TTL, TTL);
}

/// The period id of an escrow milestone: the whole sha256(escrow address as 56 ASCII chars ||
/// milestone as u32 big-endian). It depends on nothing shared, so two visits opening their months at
/// the same time never touch the same entry, and taking another escrow's id means a sha256 preimage.
pub fn id_of(env: &Env, escrow: &Address, hito: u32) -> BytesN<32> {
    let mut data = Bytes::from(escrow.to_string());
    data.extend_from_array(&hito.to_be_bytes());
    env.crypto().sha256(&data).to_bytes()
}

pub fn get(env: &Env, id: &BytesN<32>) -> Result<Period, Error> {
    env.storage().persistent().get(&DataKey::Period(id.clone())).ok_or(Error::NoPeriod)
}

#[allow(clippy::too_many_arguments)]
pub fn open(
    env: &Env,
    owner: Address,
    issuer: Address,
    equipo: u32,
    mascara: u32,
    fecha_control: u32,
    cupos: u32,
    escrow: Address,
    hito: u32,
) -> Result<BytesN<32>, Error> {
    owner.require_auth();
    if cupos == 0 || !(1..=4).contains(&equipo) || mascara == 0 || mascara > 15 {
        return Err(Error::InvalidPeriod);
    }
    let e = match EscrowClient::new(env, &escrow).try_get_escrow() {
        Ok(Ok(e)) => e,
        _ => return Err(Error::NotAnEscrow),
    };
    let me = env.current_contract_address();
    if e.roles.approvers.len() != 1 || e.roles.approvers.get(0) != Some(me) {
        return Err(Error::NotSoleApprover);
    }
    if !e.roles.release_signers.contains(&owner) {
        return Err(Error::OwnerCannotRelease);
    }
    if hito >= e.milestones.len() {
        return Err(Error::InvalidPeriod);
    }
    let id = id_of(env, &escrow, hito);
    if env.storage().persistent().has(&DataKey::Period(id.clone())) {
        return Err(Error::PeriodExists);
    }
    let p = Period { issuer, equipo, mascara, fecha_control, cupos, count: 0, approved: false, escrow, hito };
    save(env, &id, &p);
    Ok(id)
}

/// Counts one slot for a valid proof on the issuer's current root, with a nullifier not seen before
/// in this period. The public inputs come from the period, never from the caller.
pub fn submit(env: &Env, id: &BytesN<32>, proof: Proof, nullifier: BytesN<32>) -> Result<u32, Error> {
    let mut p = get(env, id)?;
    if !verifier::is_canonical(&nullifier) {
        return Err(Error::NullifierOutOfRange);
    }
    let root = registry::root(env, &p.issuer).ok_or(Error::NoRoot)?;
    let seen = DataKey::Nullifier(id.clone(), nullifier.clone());
    if env.storage().persistent().has(&seen) {
        return Err(Error::NullifierUsed);
    }
    let contexto = context::period(env, id);
    let inputs = verifier::public_inputs(env, &root, p.equipo, p.mascara, p.fecha_control, &contexto, &nullifier);
    if !verifier::verify_with_stored_key(env, &proof, &inputs) {
        return Err(Error::InvalidProof);
    }
    env.storage().persistent().set(&seen, &true);
    env.storage().persistent().extend_ttl(&seen, TTL, TTL);
    p.count += 1;
    save(env, id, &p);
    Ok(p.count)
}

pub fn is_complete(env: &Env, id: &BytesN<32>) -> Result<bool, Error> {
    let p = get(env, id)?;
    Ok(p.count >= p.cupos)
}

/// Anyone may ask. crew_gate approves the milestone as its sole approver, only with every slot filled.
pub fn approve(env: &Env, id: &BytesN<32>) -> Result<(), Error> {
    let mut p = get(env, id)?;
    if p.approved {
        return Err(Error::AlreadyApproved);
    }
    if p.count < p.cupos {
        return Err(Error::Incomplete);
    }
    // The escrow's errors carry codes that would read as crew_gate's; any refusal is EscrowRefused.
    let approved = EscrowClient::new(env, &p.escrow).try_approve_milestones(&vec![env, p.hito], &env.current_contract_address());
    if !matches!(approved, Ok(Ok(()))) {
        return Err(Error::EscrowRefused);
    }
    p.approved = true;
    save(env, id, &p);
    Ok(())
}

#[cfg(test)]
pub fn keys(env: &Env, id: &BytesN<32>, nullifier: &BytesN<32>) -> std::vec::Vec<DataKey> {
    let _ = get(env, id).unwrap();
    std::vec![DataKey::Period(id.clone()), DataKey::Nullifier(id.clone(), nullifier.clone())]
}
