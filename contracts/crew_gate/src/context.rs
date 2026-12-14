//! The proof context: what binds a proof to one period of this contract, or to one gate on one day.
//!
//! period: sha256(crew_gate address as 56 ASCII chars || "period" || the 32 bytes of the period id)
//! gate:   sha256(crew_gate address as 56 ASCII chars || "gate" || gate id ASCII || date as u32 big-endian)
//! In both, the most significant byte is set to zero so the value is a BN254 field element.

use soroban_sdk::{Bytes, BytesN, Env, String};

fn address_ascii(env: &Env) -> Bytes {
    Bytes::from(env.current_contract_address().to_string())
}

fn to_field(env: &Env, data: &Bytes) -> BytesN<32> {
    let mut out = env.crypto().sha256(data).to_array();
    out[0] = 0;
    BytesN::from_array(env, &out)
}

pub fn period(env: &Env, id: &BytesN<32>) -> BytesN<32> {
    let mut data = address_ascii(env);
    data.extend_from_slice(b"period");
    data.append(&Bytes::from(id.clone()));
    to_field(env, &data)
}

pub fn gate(env: &Env, gate: &String, date: u32) -> BytesN<32> {
    let mut data = address_ascii(env);
    data.extend_from_slice(b"gate");
    data.append(&Bytes::from(gate.clone()));
    data.extend_from_array(&date.to_be_bytes());
    to_field(env, &data)
}
