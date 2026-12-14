extern crate std;

use super::escrow_client::{Dispute, Escrow, Milestone, MilestoneApprovals, Roles, Trustline};
use super::{verifier, CrewGate, CrewGateClient, Error, Proof, VerificationKey, TTL};
use soroban_sdk::{
    contract, contractimpl,
    crypto::bn254::{Bn254Fr, Bn254G1Affine, Bn254G2Affine},
    symbol_short,
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, AuthorizedFunction, Events as _, Ledger as _, MockAuth, MockAuthInvoke,
    },
    vec, Address, Bytes, BytesN, Env, IntoVal, String, Symbol, Vec,
};
use std::string::String as StdString;
use std::vec::Vec as StdVec;

// ---------------------------------------------------------------------------------------------
// The real receipt_anchor, loaded from its built wasm (run `stellar contract build` first).

mod anchor_wasm {
    use soroban_sdk::{contractclient, Address, BytesN, Env};
    use std::path::Path;

    #[contractclient(name = "ReceiptAnchorClient")]
    #[allow(dead_code)]
    pub trait ReceiptAnchorApi {
        fn anchor(env: Env, signer: Address, receipt_hash: BytesN<32>);
        fn anchored(env: Env, signer: Address, receipt_hash: BytesN<32>) -> bool;
    }

    /// The test sources of crew_gate; every other file in src/ is checked against the built wasm.
    const TEST_FILES: [&str; 4] = ["test.rs", "test_review.rs", "test_second_set.rs", "test_third_set.rs"];

    /// Reads a built wasm and refuses it if any source file of its crate (tests aside) is newer.
    pub fn built(name: &str) -> std::vec::Vec<u8> {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        let path = root.join(std::format!("target/wasm32v1-none/release/{name}.wasm"));
        let wasm = std::fs::read(&path).unwrap_or_else(|_| panic!("{name}.wasm: run `stellar contract build` first"));
        let built = std::fs::metadata(&path).unwrap().modified().unwrap();
        for f in std::fs::read_dir(root.join(name).join("src")).unwrap() {
            let f = f.unwrap();
            if !TEST_FILES.contains(&f.file_name().to_string_lossy().as_ref()) {
                assert!(f.metadata().unwrap().modified().unwrap() <= built, "stale {name}.wasm: rebuild");
            }
        }
        wasm
    }

    pub fn register(env: &Env) -> Address {
        env.register(built("receipt_anchor").as_slice(), ())
    }
}
use anchor_wasm::ReceiptAnchorClient;

// ---------------------------------------------------------------------------------------------
// Shared vectors written by the circuit (repo/app/src/lib/chain/vectors/vigencia.json).

fn vectors() -> serde_json::Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../app/src/lib/chain/vectors/vigencia.json");
    serde_json::from_str(&std::fs::read_to_string(path).expect("vectors file")).unwrap()
}

fn unhex(s: &str) -> StdVec<u8> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
}

fn arr<const N: usize>(s: &str) -> [u8; N] {
    unhex(s).try_into().expect("hex length")
}

fn str_of<'a>(v: &'a serde_json::Value, path: &[&str]) -> &'a str {
    let mut cur = v;
    for p in path {
        cur = &cur[*p];
    }
    cur.as_str().unwrap_or_else(|| panic!("missing {path:?}"))
}

fn vk_from(env: &Env, v: &serde_json::Value) -> VerificationKey {
    let k = &v["soroban"]["vk"];
    let g1 = |s: &str| Bn254G1Affine::from_array(env, &arr::<64>(s));
    let g2 = |s: &str| Bn254G2Affine::from_array(env, &arr::<128>(s));
    let mut ic = Vec::new(env);
    for p in k["ic"].as_array().unwrap() {
        ic.push_back(g1(p.as_str().unwrap()));
    }
    VerificationKey {
        alpha: g1(k["alpha"].as_str().unwrap()),
        beta: g2(k["beta"].as_str().unwrap()),
        gamma: g2(k["gamma"].as_str().unwrap()),
        delta: g2(k["delta"].as_str().unwrap()),
        ic,
    }
}

struct Case {
    proof: Proof,
    nullifier: BytesN<32>,
    root: BytesN<32>,
    public: StdVec<StdString>,
}

fn case(env: &Env, v: &serde_json::Value, name: &str) -> Case {
    let c = v["cases"].as_array().unwrap().iter().find(|c| c["name"] == name).unwrap();
    let s = &c["soroban"];
    let root_dec = c["root"].as_str().unwrap();
    let root_hex = if root_dec == v["tree"]["root"].as_str().unwrap() {
        str_of(v, &["tree", "rootHex"])
    } else {
        str_of(v, &["tree", "rootAfterRevoking0Hex"])
    };
    Case {
        proof: Proof {
            a: Bn254G1Affine::from_array(env, &arr::<64>(s["a"].as_str().unwrap())),
            b: Bn254G2Affine::from_array(env, &arr::<128>(s["b"].as_str().unwrap())),
            c: Bn254G1Affine::from_array(env, &arr::<64>(s["c"].as_str().unwrap())),
        },
        nullifier: BytesN::from_array(env, &arr::<32>(c["nullifierHex"].as_str().unwrap())),
        root: BytesN::from_array(env, &arr::<32>(root_hex)),
        public: c["publicSignals"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().into()).collect(),
    }
}

fn root_hex(env: &Env, v: &serde_json::Value, key: &str) -> BytesN<32> {
    BytesN::from_array(env, &arr::<32>(str_of(v, &["tree", key])))
}

/// Decimal string to a 32-byte big-endian field element.
fn fr_dec(env: &Env, dec: &str) -> Bn254Fr {
    let mut acc = [0u8; 32];
    for ch in dec.bytes() {
        let mut carry = (ch - b'0') as u32;
        for b in acc.iter_mut().rev() {
            let x = (*b as u32) * 10 + carry;
            *b = (x & 0xff) as u8;
            carry = x >> 8;
        }
        assert_eq!(carry, 0);
    }
    Bn254Fr::from_bytes(BytesN::from_array(env, &acc))
}

// BN254 scalar field order r, big-endian.
const R: [u8; 32] = [
    0x30, 0x64, 0x4e, 0x72, 0xe1, 0x31, 0xa0, 0x29, 0xb8, 0x50, 0x45, 0xb6, 0x81, 0x81, 0x58, 0x5d,
    0x28, 0x33, 0xe8, 0x48, 0x79, 0xb9, 0x70, 0x91, 0x43, 0xe1, 0xf5, 0x93, 0xf0, 0x00, 0x00, 0x01,
];

fn plus_r(n: &BytesN<32>) -> BytesN<32> {
    let a = n.to_array();
    let mut out = [0u8; 32];
    let mut carry = 0u16;
    for i in (0..32).rev() {
        let s = a[i] as u16 + R[i] as u16 + carry;
        out[i] = (s & 0xff) as u8;
        carry = s >> 8;
    }
    assert_eq!(carry, 0, "nullifier + r overflows 256 bits");
    BytesN::from_array(n.env(), &out)
}

// ---------------------------------------------------------------------------------------------
// A stand-in for the Trustless Work v2 escrow: the same get_escrow and approve_milestones shape.

#[contract]
pub struct MockEscrow;

#[contractimpl]
impl MockEscrow {
    pub fn set_escrow(env: Env, escrow: Escrow) {
        env.storage().instance().set(&symbol_short!("e"), &escrow);
    }

    pub fn get_escrow(env: Env) -> Escrow {
        env.storage().instance().get(&symbol_short!("e")).unwrap()
    }

    pub fn approve_milestones(env: Env, milestone_indices: Vec<u32>, approver: Address) {
        approver.require_auth();
        let mut e: Escrow = env.storage().instance().get(&symbol_short!("e")).unwrap();
        assert!(e.roles.approvers.contains(&approver), "unauthorized approver");
        for i in milestone_indices.iter() {
            let mut m = e.milestones.get(i).unwrap();
            m.approvals.approved_by.push_back(approver.clone());
            m.approvals.approval_count += 1;
            e.milestones.set(i, m);
        }
        env.storage().instance().set(&symbol_short!("e"), &e);
    }
}

fn milestone(env: &Env, receiver: &Address) -> Milestone {
    Milestone {
        amount: 1_000_000_000,
        approvals: MilestoneApprovals { approval_count: 0, approved_by: Vec::new(env), target: 1 },
        description: String::from_str(env, "Crew slots for the month"),
        dispute: Dispute { is_disputed: false, reason: String::from_str(env, ""), resolved: false },
        evidence: String::from_str(env, ""),
        receiver: receiver.clone(),
        released: false,
        status: String::from_str(env, "pending"),
    }
}

fn escrow_with(env: &Env, approvers: Vec<Address>, release_signers: Vec<Address>) -> Address {
    let id = env.register(MockEscrow, ());
    fill_escrow(env, &id, approvers, release_signers);
    id
}

/// A mock escrow at a fixed address, so the period id derived from it is known in advance.
fn escrow_at(env: &Env, at: &Address, approvers: Vec<Address>, release_signers: Vec<Address>) -> Address {
    let id = env.register_at(at, MockEscrow, ());
    fill_escrow(env, &id, approvers, release_signers);
    id
}

fn fill_escrow(env: &Env, id: &Address, approvers: Vec<Address>, release_signers: Vec<Address>) {
    let contractor = Address::generate(env);
    let e = Escrow {
        description: String::from_str(env, "Demo month"),
        engagement_id: String::from_str(env, "demo"),
        milestones: vec![env, milestone(env, &contractor), milestone(env, &contractor)],
        platform_fee: 0,
        receiver_memo: 0,
        roles: Roles {
            admin: Address::generate(env),
            approvers,
            dispute_resolvers: vec![env, Address::generate(env)],
            observers: Vec::new(env),
            platform: Address::generate(env),
            release_signers,
            service_providers: vec![env, contractor],
        },
        title: String::from_str(env, "Demo month"),
        trustline: Trustline { address: Address::generate(env) },
    };
    MockEscrowClient::new(env, id).set_escrow(&e);
}

// ---------------------------------------------------------------------------------------------

struct T {
    env: Env,
    v: serde_json::Value,
    gate: CrewGateClient<'static>,
    anchor: ReceiptAnchorClient<'static>,
    issuer: Address,
    owner: Address,
    /// The vectors' escrow: its milestone 0 gives the period id the vectors' contexts use.
    escrow: Address,
}

fn setup() -> T {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    env.ledger().with_mut(|l| {
        l.sequence_number = 1_000;
        l.max_entry_ttl = 3_110_400;
    });
    let v = vectors();
    let anchor_id = anchor_wasm::register(&env);
    // crew_gate lives at the address the vectors used for their contexts.
    let gate_id = Address::from_str(&env, str_of(&v, &["crewGate"]));
    env.register_at(&gate_id, CrewGate, (vk_from(&env, &v), anchor_id.clone()));
    let owner = Address::generate(&env);
    let escrow = escrow_at(
        &env,
        &Address::from_str(&env, str_of(&v, &["escrow"])),
        vec![&env, gate_id.clone()],
        vec![&env, owner.clone()],
    );
    T {
        gate: CrewGateClient::new(&env, &gate_id),
        anchor: ReceiptAnchorClient::new(&env, &anchor_id),
        issuer: Address::generate(&env),
        owner,
        escrow,
        env,
        v,
    }
}

impl T {
    fn receipt(&self, b: u8) -> BytesN<32> {
        BytesN::from_array(&self.env, &[b; 32])
    }
    fn root(&self) -> BytesN<32> {
        root_hex(&self.env, &self.v, "rootHex")
    }
    fn issue_vector_root(&self) {
        self.gate.issue(&self.issuer, &self.root(), &self.receipt(9));
    }
    /// The vectors' escrow, with crew_gate as sole approver and the owner as release signer.
    fn good_escrow(&self) -> Address {
        self.escrow.clone()
    }
    /// Another escrow like it, at a fresh address.
    fn other_escrow(&self) -> Address {
        escrow_with(&self.env, vec![&self.env, self.gate.address.clone()], vec![&self.env, self.owner.clone()])
    }
    /// The period id the vectors' contexts were made for.
    fn vector_period(&self) -> BytesN<32> {
        BytesN::from_array(&self.env, &arr::<32>(str_of(&self.v, &["periodIdHex"])))
    }
    /// Opens the vectors' period (equipo 1, mask 15, control date 20261207) on milestone 0 of their escrow.
    fn open(&self, cupos: u32) -> (BytesN<32>, Address) {
        let escrow = self.good_escrow();
        let id = self.gate.open_period(&self.owner, &self.issuer, &1, &15, &20261207, &cupos, &escrow, &0);
        (id, escrow)
    }
    /// Opens the same kind of period on another escrow: another period id, another context.
    fn open_other(&self, cupos: u32) -> (BytesN<32>, Address) {
        let escrow = self.other_escrow();
        let id = self.gate.open_period(&self.owner, &self.issuer, &1, &15, &20261207, &cupos, &escrow, &0);
        (id, escrow)
    }
    fn case(&self, name: &str) -> Case {
        case(&self.env, &self.v, name)
    }
    fn gate_name(&self) -> String {
        String::from_str(&self.env, str_of(&self.v, &["gate"]))
    }
}

// ---------------------------------------------------------------------------------------------
// Registry

#[test]
fn issue_publishes_the_root_and_anchors_in_one_call() {
    let t = setup();
    t.env.mock_all_auths();
    let root = t.root();
    let receipt = t.receipt(1);
    t.gate.issue(&t.issuer, &root, &receipt);
    // Read before any other call: env.auths() describes the last top-level invocation.
    let auths = t.env.auths();

    assert_eq!(t.gate.current_root(&t.issuer), Some(root.clone()));
    assert!(t.anchor.anchored(&t.issuer, &receipt));

    // One authorization by the issuer covers issue() and the nested anchor().
    assert_eq!(auths.len(), 1);
    let (who, inv) = &auths[0];
    assert_eq!(who, &t.issuer);
    assert_eq!(
        inv.function,
        AuthorizedFunction::Contract((
            t.gate.address.clone(),
            Symbol::new(&t.env, "issue"),
            (t.issuer.clone(), root, receipt.clone()).into_val(&t.env)
        ))
    );
    assert_eq!(inv.sub_invocations.len(), 1);
    assert_eq!(
        inv.sub_invocations[0].function,
        AuthorizedFunction::Contract((
            t.anchor.address.clone(),
            Symbol::new(&t.env, "anchor"),
            (t.issuer.clone(), receipt).into_val(&t.env)
        ))
    );
}

#[test]
fn issue_from_another_address_fails() {
    let t = setup();
    let other = Address::generate(&t.env);
    let root = t.root();
    let receipt = t.receipt(2);
    // Only `other` signs; the call names t.issuer.
    t.env.mock_auths(&[MockAuth {
        address: &other,
        invoke: &MockAuthInvoke {
            contract: &t.gate.address,
            fn_name: "issue",
            args: (t.issuer.clone(), root.clone(), receipt.clone()).into_val(&t.env),
            sub_invokes: &[],
        },
    }]);
    assert!(t.gate.try_issue(&t.issuer, &root, &receipt).is_err());
    assert_eq!(t.gate.current_root(&t.issuer), None);
    assert!(!t.anchor.anchored(&t.issuer, &receipt));
    assert!(!t.anchor.anchored(&other, &receipt));
}

#[test]
fn issue_with_an_already_anchored_receipt_fails_with_already_anchored() {
    let t = setup();
    t.env.mock_all_auths();
    let receipt = t.receipt(8);
    t.gate.issue(&t.issuer, &t.root(), &receipt);
    let after = root_hex(&t.env, &t.v, "rootAfterRevoking0Hex");
    // The same issuer and the same receipt again. The anchor contract's own error code would read
    // as NoRoot; crew_gate names it, and the root does not change.
    assert_eq!(t.gate.try_issue(&t.issuer, &after, &receipt), Err(Ok(Error::AlreadyAnchored)));
    assert_eq!(t.gate.current_root(&t.issuer), Some(t.root()));
    assert!(t.anchor.anchored(&t.issuer, &receipt));
}

#[test]
fn a_third_party_anchoring_the_same_hash_under_its_own_address_does_not_block_the_real_signer() {
    let t = setup();
    t.env.mock_all_auths();
    let squatter = Address::generate(&t.env);
    let receipt = t.receipt(0x45);
    // The squatter sees the receipt hash first and anchors it under its own address.
    t.anchor.anchor(&squatter, &receipt);
    t.gate.issue(&t.issuer, &t.root(), &receipt);
    assert_eq!(t.gate.current_root(&t.issuer), Some(t.root()));
    assert!(t.anchor.anchored(&t.issuer, &receipt));
    assert!(t.anchor.anchored(&squatter, &receipt));
}

#[test]
fn revoke_flips_the_bit_and_replaces_the_root_atomically() {
    let t = setup();
    t.env.mock_all_auths();
    let after = root_hex(&t.env, &t.v, "rootAfterRevoking0Hex");

    assert_eq!(t.gate.try_revoke(&t.issuer, &0, &after), Err(Ok(Error::NoRoot)));
    assert!(!t.gate.is_revoked(&t.issuer, &0));

    t.issue_vector_root();
    t.gate.revoke(&t.issuer, &0, &after);
    // Both changes belong to the one revoke call the issuer signed.
    let auths = t.env.auths();
    assert!(t.gate.is_revoked(&t.issuer, &0));
    assert!(!t.gate.is_revoked(&t.issuer, &1));
    assert_eq!(t.gate.current_root(&t.issuer), Some(after));
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, t.issuer);
}

#[test]
fn revoke_from_another_address_fails() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let other = Address::generate(&t.env);
    let after = root_hex(&t.env, &t.v, "rootAfterRevoking0Hex");
    t.env.mock_auths(&[MockAuth {
        address: &other,
        invoke: &MockAuthInvoke {
            contract: &t.gate.address,
            fn_name: "revoke",
            args: (t.issuer.clone(), 0u32, after.clone()).into_val(&t.env),
            sub_invokes: &[],
        },
    }]);
    assert!(t.gate.try_revoke(&t.issuer, &0, &after).is_err());
    assert!(!t.gate.is_revoked(&t.issuer, &0));
    assert_eq!(t.gate.current_root(&t.issuer), Some(t.root()));
}

// ---------------------------------------------------------------------------------------------
// Verifier

#[test]
fn the_vector_proof_verifies_an_altered_proof_does_not() {
    let t = setup();
    let env = &t.env;
    let vk = vk_from(env, &t.v);
    let op = t.case("operator");
    let mate = t.case("crewmate");
    let inputs = |public: &StdVec<StdString>| {
        let mut out = Vec::new(env);
        for p in public {
            out.push_back(fr_dec(env, p));
        }
        out
    };
    assert!(verifier::verify(env, &vk, &op.proof, &inputs(&op.public)));
    assert!(verifier::verify(env, &vk, &mate.proof, &inputs(&mate.public)));

    // Altered public input: the control date one day later.
    let mut altered = op.public.clone();
    altered[3] = "20261208".into();
    assert!(!verifier::verify(env, &vk, &op.proof, &inputs(&altered)));

    // Altered proof: a valid curve point from another proof in place of C.
    let mut mixed = op.proof.clone();
    mixed.c = mate.proof.c.clone();
    assert!(!verifier::verify(env, &vk, &mixed, &inputs(&op.public)));

    // Six public inputs are required; five are refused.
    let mut short = inputs(&op.public);
    short.pop_back();
    assert!(!verifier::verify(env, &vk, &op.proof, &short));
}

#[test]
fn the_constructor_accepts_seven_ic_points_and_rejects_zero_six_and_eight() {
    let v = vectors();
    let deploys = |change: &dyn Fn(&Env, &mut VerificationKey)| {
        let env = Env::default();
        env.cost_estimate().budget().reset_unlimited();
        let mut vk = vk_from(&env, &v);
        change(&env, &mut vk);
        let anchor = anchor_wasm::register(&env);
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| env.register(CrewGate, (vk, anchor)))).is_ok()
    };
    assert!(deploys(&|_, _| {}), "the vectors' key, 7 points");
    assert!(!deploys(&|_, vk| vk.ic.pop_back().map(|_| ()).unwrap()), "6 points");
    assert!(!deploys(&|_, vk| vk.ic.push_back(vk.ic.get(0).unwrap())), "8 points");
    assert!(!deploys(&|e, vk| vk.ic = Vec::new(e)), "0 points");
}

// ---------------------------------------------------------------------------------------------
// Interface of the built wasm (run `stellar contract build` first).

mod spec {
    use soroban_sdk::xdr::{Limited, Limits, ReadXdr, ScSpecEntry, ScSpecTypeDef};
    use std::{string::String, vec::Vec};

    fn leb(b: &[u8], i: &mut usize) -> usize {
        let (mut out, mut shift) = (0usize, 0);
        loop {
            let x = b[*i];
            *i += 1;
            out |= ((x & 0x7f) as usize) << shift;
            if x & 0x80 == 0 {
                return out;
            }
            shift += 7;
        }
    }

    /// Function name and, per input, its name and the user-defined types it mentions.
    pub fn functions() -> Vec<(String, Vec<(String, Vec<String>)>)> {
        // Refused if older than any non-test source file, so the interface read is current.
        let wasm = super::anchor_wasm::built("crew_gate");
        let mut i = 8;
        let mut spec = None;
        while i < wasm.len() {
            let id = wasm[i];
            i += 1;
            let size = leb(&wasm, &mut i);
            let end = i + size;
            if id == 0 {
                let mut j = i;
                let n = leb(&wasm, &mut j);
                if &wasm[j..j + n] == b"contractspecv0" {
                    spec = Some(wasm[j + n..end].to_vec());
                }
            }
            i = end;
        }
        let spec = spec.expect("contractspecv0 section");
        let mut out = Vec::new();
        let mut r = Limited::new(std::io::Cursor::new(spec), Limits::none());
        for e in ScSpecEntry::read_xdr_iter(&mut r) {
            if let ScSpecEntry::FunctionV0(f) = e.unwrap() {
                let inputs = f
                    .inputs
                    .iter()
                    .map(|inp| {
                        let mut udts = Vec::new();
                        udts_of(&inp.type_, &mut udts);
                        (inp.name.to_utf8_string_lossy(), udts)
                    })
                    .collect();
                out.push((f.name.0.to_utf8_string_lossy(), inputs));
            }
        }
        out
    }

    fn udts_of(t: &ScSpecTypeDef, out: &mut Vec<String>) {
        match t {
            ScSpecTypeDef::Udt(u) => out.push(u.name.to_utf8_string_lossy()),
            ScSpecTypeDef::Option(o) => udts_of(&o.value_type, out),
            ScSpecTypeDef::Vec(v) => udts_of(&v.element_type, out),
            ScSpecTypeDef::Map(m) => {
                udts_of(&m.key_type, out);
                udts_of(&m.value_type, out)
            }
            ScSpecTypeDef::Tuple(tu) => tu.value_types.iter().for_each(|x| udts_of(x, out)),
            ScSpecTypeDef::Result(r) => udts_of(&r.ok_type, out),
            _ => {}
        }
    }
}

#[test]
fn no_function_other_than_the_constructor_takes_a_verification_key() {
    let fns = spec::functions();
    assert!(fns.iter().any(|(n, _)| n == "__constructor"));
    let ctor = fns.iter().find(|(n, _)| n == "__constructor").unwrap();
    assert!(ctor.1.iter().any(|(_, u)| u.iter().any(|x| x == "VerificationKey")));
    for (name, inputs) in fns.iter().filter(|(n, _)| n != "__constructor") {
        for (input, udts) in inputs {
            assert!(!udts.iter().any(|u| u == "VerificationKey"), "{name}({input}) takes a key");
            assert!(!input.contains("vk") && !input.contains("key"), "{name}({input})");
        }
    }
}

#[test]
fn there_is_no_initialize_function() {
    let fns = spec::functions();
    assert_eq!(fns.len(), 13, "{fns:?}");
    for (name, _) in &fns {
        assert!(!name.to_lowercase().contains("init"), "{name}");
    }
}

#[test]
fn there_is_no_function_that_sets_the_bit_without_the_root() {
    let fns = spec::functions();
    // The only writer of the revocation bit is revoke, and it always carries the new root.
    let writers: StdVec<_> = fns.iter().filter(|(n, _)| n.contains("revok") && n != "is_revoked").collect();
    assert_eq!(writers.len(), 1, "{writers:?}");
    let (name, inputs) = writers[0];
    assert_eq!(name, "revoke");
    let names: StdVec<_> = inputs.iter().map(|(n, _)| n.as_str()).collect();
    assert_eq!(names, ["issuer", "index", "new_root"]);
}

// ---------------------------------------------------------------------------------------------
// Payment

#[test]
fn a_valid_proof_counts_one() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    assert_eq!(id, t.vector_period(), "the id is derived from the escrow and the milestone");
    let op = t.case("operator");
    assert_eq!(t.gate.submit(&id, &op.proof, &op.nullifier), 1);
    assert_eq!(t.gate.period(&id).count, 1);
    assert!(!t.gate.is_complete(&id));
}

#[test]
fn submit_before_any_root_fails_with_no_root() {
    let t = setup();
    t.env.mock_all_auths();
    let (id, _) = t.open(3);
    let op = t.case("operator");
    assert_eq!(t.gate.try_submit(&id, &op.proof, &op.nullifier), Err(Ok(Error::NoRoot)));
}

#[test]
fn the_same_proof_twice_counts_zero() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    let op = t.case("operator");
    t.gate.submit(&id, &op.proof, &op.nullifier);
    assert_eq!(t.gate.try_submit(&id, &op.proof, &op.nullifier), Err(Ok(Error::NullifierUsed)));
    assert_eq!(t.gate.period(&id).count, 1);
}

#[test]
fn a_proof_for_another_period_counts_zero() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (first, _) = t.open(3);
    let (second, _) = t.open_other(3);
    assert_eq!(first, t.vector_period());
    assert_ne!(first, second);
    let op = t.case("operator"); // made with the context of the vectors' period
    assert_eq!(t.gate.try_submit(&second, &op.proof, &op.nullifier), Err(Ok(Error::InvalidProof)));
    assert_eq!(t.gate.period(&second).count, 0);
}

#[test]
fn a_proof_for_another_equipment_counts_zero() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let escrow = t.good_escrow();
    let id = t.gate.open_period(&t.owner, &t.issuer, &2, &15, &20261207, &3, &escrow, &0);
    assert_eq!(id, t.vector_period(), "same context as the proof: only the equipment differs");
    let op = t.case("operator"); // equipo 1
    assert_eq!(t.gate.try_submit(&id, &op.proof, &op.nullifier), Err(Ok(Error::InvalidProof)));
    assert_eq!(t.gate.period(&id).count, 0);
}

#[test]
fn a_proof_on_an_old_root_counts_zero_and_one_on_the_new_root_counts() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    // Leaf 0 is revoked: the issuer publishes the new root.
    t.gate.revoke(&t.issuer, &0, &root_hex(&t.env, &t.v, "rootAfterRevoking0Hex"));
    let op = t.case("operator");
    assert_eq!(t.gate.try_submit(&id, &op.proof, &op.nullifier), Err(Ok(Error::InvalidProof)));
    let mate_old = t.case("crewmate"); // a valid proof, but on the old root
    assert_eq!(t.gate.try_submit(&id, &mate_old.proof, &mate_old.nullifier), Err(Ok(Error::InvalidProof)));
    let mate = t.case("crewmateAfterRevocation");
    assert_eq!(mate.root, t.gate.current_root(&t.issuer).unwrap());
    assert_eq!(t.gate.submit(&id, &mate.proof, &mate.nullifier), 1);
}

#[test]
fn the_nullifier_plus_the_field_order_counts_zero() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    let op = t.case("operator");
    assert_eq!(t.gate.submit(&id, &op.proof, &op.nullifier), 1);
    let shifted = plus_r(&op.nullifier);
    assert_eq!(t.gate.try_submit(&id, &op.proof, &shifted), Err(Ok(Error::NullifierOutOfRange)));
    assert_eq!(t.gate.period(&id).count, 1);
}

#[test]
fn the_nullifier_plus_the_field_order_is_refused_even_first() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    let op = t.case("operator");
    let shifted = plus_r(&op.nullifier);
    assert_eq!(t.gate.try_submit(&id, &op.proof, &shifted), Err(Ok(Error::NullifierOutOfRange)));
    assert_eq!(t.gate.submit(&id, &op.proof, &op.nullifier), 1);
}

#[test]
fn open_period_fails_when_crew_gate_is_not_the_sole_approver() {
    let t = setup();
    t.env.mock_all_auths();
    let e = &t.env;
    let shared = escrow_with(e, vec![e, t.gate.address.clone(), t.owner.clone()], vec![e, t.owner.clone()]);
    assert_eq!(
        t.gate.try_open_period(&t.owner, &t.issuer, &1, &15, &20261207, &3, &shared, &0),
        Err(Ok(Error::NotSoleApprover))
    );
    let other = escrow_with(e, vec![e, t.owner.clone()], vec![e, t.owner.clone()]);
    assert_eq!(
        t.gate.try_open_period(&t.owner, &t.issuer, &1, &15, &20261207, &3, &other, &0),
        Err(Ok(Error::NotSoleApprover))
    );
}

#[test]
fn open_period_fails_when_owner_is_not_a_release_signer() {
    let t = setup();
    t.env.mock_all_auths();
    let e = &t.env;
    let foreign = escrow_with(e, vec![e, t.gate.address.clone()], vec![e, Address::generate(e)]);
    assert_eq!(
        t.gate.try_open_period(&t.owner, &t.issuer, &1, &15, &20261207, &3, &foreign, &0),
        Err(Ok(Error::OwnerCannotRelease))
    );
}

#[test]
fn open_period_fails_when_a_period_exists_for_that_escrow_and_milestone() {
    let t = setup();
    t.env.mock_all_auths();
    let (first, escrow) = t.open(3);
    assert_eq!(
        t.gate.try_open_period(&t.owner, &t.issuer, &1, &15, &20261207, &3, &escrow, &0),
        Err(Ok(Error::PeriodExists))
    );
    // The other milestone of the same escrow is free, with its own id.
    let second = t.gate.open_period(&t.owner, &t.issuer, &1, &15, &20261207, &3, &escrow, &1);
    assert_ne!(second, first);
    assert_eq!(second, period_id_by_hand(&t.env, str_of(&t.v, &["escrow"]), 1));
}

/// sha256(escrow address as 56 ASCII chars || milestone as u32 big-endian), all 32 bytes.
fn period_id_by_hand(env: &Env, escrow: &str, hito: u32) -> BytesN<32> {
    let mut b = Bytes::from_slice(env, escrow.as_bytes());
    b.extend_from_array(&hito.to_be_bytes());
    let d = env.crypto().sha256(&b).to_array();
    BytesN::from_array(env, &d)
}

#[test]
fn the_period_id_is_the_full_sha256_of_the_escrow_and_milestone() {
    let t = setup();
    t.env.mock_all_auths();
    let (id, _) = t.open(3);
    assert_ne!(id.to_array()[8..], [0u8; 24], "the id keeps only part of the digest");
    assert_eq!(id, period_id_by_hand(&t.env, str_of(&t.v, &["escrow"]), 0));
    assert_eq!(id, t.vector_period());
}

#[test]
fn two_periods_opened_for_different_escrows_get_different_ids_that_do_not_depend_on_call_order() {
    // A second fixed escrow address (a known valid contract strkey).
    const OTHER: &str = "CDB5XX5DQS5FZJGY27AE3EDXM4ZT5ABVP7GCOLAVM7ESNCBTMTBMRFUG";
    let ids = |first_vector: bool| {
        let t = setup();
        t.env.mock_all_auths();
        let e = &t.env;
        let other = escrow_at(e, &Address::from_str(e, OTHER), vec![e, t.gate.address.clone()], vec![e, t.owner.clone()]);
        // Compared across environments, so as plain bytes.
        let open = |escrow: &Address| t.gate.open_period(&t.owner, &t.issuer, &1, &15, &20261207, &3, escrow, &0).to_array();
        if first_vector {
            let a = open(&t.escrow);
            (a, open(&other))
        } else {
            let b = open(&other);
            (open(&t.escrow), b)
        }
    };
    let (a1, b1) = ids(true);
    let (a2, b2) = ids(false);
    assert_eq!((a1, b1), (a2, b2), "ids depend on call order");
    assert_ne!(a1, b1);
    let t = setup();
    assert_eq!(a1, t.vector_period().to_array());
    assert_eq!(a1, period_id_by_hand(&t.env, str_of(&t.v, &["escrow"]), 0).to_array());
    assert_eq!(b1, period_id_by_hand(&t.env, OTHER, 0).to_array());
}

#[test]
fn open_period_requires_the_owner_signature() {
    let t = setup();
    let escrow = t.good_escrow();
    assert!(t.gate.try_open_period(&t.owner, &t.issuer, &1, &15, &20261207, &3, &escrow, &0).is_err());
}

#[test]
fn open_period_rejects_values_no_proof_can_meet() {
    let t = setup();
    t.env.mock_all_auths();
    let escrow = t.good_escrow();
    let o = |equipo: u32, mascara: u32, cupos: u32, hito: u32| {
        t.gate.try_open_period(&t.owner, &t.issuer, &equipo, &mascara, &20261207, &cupos, &escrow, &hito)
    };
    assert_eq!(o(1, 15, 0, 0), Err(Ok(Error::InvalidPeriod)), "zero slots");
    assert_eq!(o(0, 15, 3, 0), Err(Ok(Error::InvalidPeriod)), "equipment 0");
    assert_eq!(o(5, 15, 3, 0), Err(Ok(Error::InvalidPeriod)), "equipment 5");
    assert_eq!(o(1, 0, 3, 0), Err(Ok(Error::InvalidPeriod)), "empty mask");
    assert_eq!(o(1, 16, 3, 0), Err(Ok(Error::InvalidPeriod)), "mask 16");
    assert_eq!(o(1, 15, 3, 2), Err(Ok(Error::InvalidPeriod)), "milestone 2 of 2");
}

#[test]
fn approve_fails_while_incomplete_and_approves_once_complete() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, escrow) = t.open(2);
    let op = t.case("operator");
    let mate = t.case("crewmate");
    assert_eq!(t.gate.try_approve(&id), Err(Ok(Error::Incomplete)));
    t.gate.submit(&id, &op.proof, &op.nullifier);
    assert_eq!(t.gate.try_approve(&id), Err(Ok(Error::Incomplete)));
    assert_eq!(t.gate.submit(&id, &mate.proof, &mate.nullifier), 2);
    assert!(t.gate.is_complete(&id));

    // Anyone may ask; no signature is mocked: crew_gate authorizes as the direct invoker.
    t.env.set_auths(&[]);
    t.gate.approve(&id);
    let m = MockEscrowClient::new(&t.env, &escrow).get_escrow().milestones.get(0).unwrap();
    assert_eq!(m.approvals.approved_by, vec![&t.env, t.gate.address.clone()]);
    assert!(t.gate.period(&id).approved);
    assert_eq!(t.gate.try_approve(&id), Err(Ok(Error::AlreadyApproved)));
}

#[test]
fn approve_reports_escrow_refused_when_the_escrow_refuses_and_stays_unapproved() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, escrow) = t.open(1);
    let op = t.case("operator");
    t.gate.submit(&id, &op.proof, &op.nullifier);
    // The escrow admin replaces the approver after the period opened.
    let mock = MockEscrowClient::new(&t.env, &escrow);
    let mut e = mock.get_escrow();
    e.roles.approvers = vec![&t.env, Address::generate(&t.env)];
    mock.set_escrow(&e);
    // The escrow's own error code would read as one of crew_gate's; crew_gate names it.
    assert_eq!(t.gate.try_approve(&id), Err(Ok(Error::EscrowRefused)));
    assert!(!t.gate.period(&id).approved);
}

#[test]
fn open_period_on_an_address_that_is_not_an_escrow_fails_with_not_an_escrow() {
    let t = setup();
    t.env.mock_all_auths();
    let not_escrow = t.anchor.address.clone();
    assert_eq!(
        t.gate.try_open_period(&t.owner, &t.issuer, &1, &15, &20261207, &3, &not_escrow, &0),
        Err(Ok(Error::NotAnEscrow))
    );
}

#[test]
fn a_missing_period_is_reported() {
    let t = setup();
    let op = t.case("operator");
    let missing = BytesN::from_array(&t.env, &[7u8; 32]);
    assert_eq!(t.gate.try_period(&missing), Err(Ok(Error::NoPeriod)));
    assert_eq!(t.gate.try_submit(&missing, &op.proof, &op.nullifier), Err(Ok(Error::NoPeriod)));
    assert_eq!(t.gate.try_approve(&missing), Err(Ok(Error::NoPeriod)));
    assert_eq!(t.gate.try_is_complete(&missing), Err(Ok(Error::NoPeriod)));
}

// ---------------------------------------------------------------------------------------------
// Gate

#[test]
fn check_is_true_for_a_valid_proof_and_false_otherwise() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let at_gate = t.case("operatorAtGate");
    let gate = t.gate_name();
    assert!(t.gate.check(&t.issuer, &gate, &1, &15, &20261207, &at_gate.proof, &at_gate.nullifier));

    // Another issuer, with its own root.
    let other = Address::generate(&t.env);
    t.gate.issue(&other, &root_hex(&t.env, &t.v, "rootAfterRevoking0Hex"), &t.receipt(3));
    assert!(!t.gate.check(&other, &gate, &1, &15, &20261207, &at_gate.proof, &at_gate.nullifier));
    // An issuer with no root at all.
    let none = Address::generate(&t.env);
    assert!(!t.gate.check(&none, &gate, &1, &15, &20261207, &at_gate.proof, &at_gate.nullifier));

    // The proof made for the payment does not open the gate.
    let for_pay = t.case("operator");
    assert!(!t.gate.check(&t.issuer, &gate, &1, &15, &20261207, &for_pay.proof, &for_pay.nullifier));
    // Another gate, another day, another equipment.
    let ramp2 = String::from_str(&t.env, "ramp-2");
    assert!(!t.gate.check(&t.issuer, &ramp2, &1, &15, &20261207, &at_gate.proof, &at_gate.nullifier));
    assert!(!t.gate.check(&t.issuer, &gate, &1, &15, &20261208, &at_gate.proof, &at_gate.nullifier));
    assert!(!t.gate.check(&t.issuer, &gate, &2, &15, &20261207, &at_gate.proof, &at_gate.nullifier));
    // A nullifier outside the field.
    let shifted = plus_r(&at_gate.nullifier);
    assert!(!t.gate.check(&t.issuer, &gate, &1, &15, &20261207, &at_gate.proof, &shifted));
    // Revoked: the gate closes.
    t.gate.revoke(&t.issuer, &0, &root_hex(&t.env, &t.v, "rootAfterRevoking0Hex"));
    assert!(!t.gate.check(&t.issuer, &gate, &1, &15, &20261207, &at_gate.proof, &at_gate.nullifier));
}

#[test]
fn check_writes_nothing_needs_no_signature_and_passes_twice() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let at_gate = t.case("operatorAtGate");
    let gate = t.gate_name();
    let e = &t.env;
    let entries = e.to_ledger_snapshot().ledger_entries;
    let instance_ttl = e.as_contract(&t.gate.address, || e.storage().instance().get_ttl());
    // Shown twice the same day at the same gate: both pass (the README declares it).
    assert!(t.gate.check(&t.issuer, &gate, &1, &15, &20261207, &at_gate.proof, &at_gate.nullifier));
    assert!(t.env.auths().is_empty(), "check asked for a signature");
    assert!(e.events().all().events().is_empty(), "check emitted an event");
    assert!(t.gate.check(&t.issuer, &gate, &1, &15, &20261207, &at_gate.proof, &at_gate.nullifier));
    assert!(!t.gate.check(&t.issuer, &gate, &1, &15, &20261208, &at_gate.proof, &at_gate.nullifier));
    // Same entries, same values, same lifetimes, and the instance was not extended.
    assert_eq!(e.to_ledger_snapshot().ledger_entries, entries, "check changed the ledger");
    assert_eq!(e.as_contract(&t.gate.address, || e.storage().instance().get_ttl()), instance_ttl);
}

#[test]
fn the_built_crew_gate_wasm_fills_the_vectors_period_and_approves() {
    // The same flow as the native tests, but executing crew_gate's compiled wasm.
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    env.ledger().with_mut(|l| {
        l.sequence_number = 1_000;
        l.max_entry_ttl = 3_110_400;
    });
    env.mock_all_auths();
    let v = vectors();
    let anchor = ReceiptAnchorClient::new(&env, &anchor_wasm::register(&env));
    let gate_id = Address::from_str(&env, str_of(&v, &["crewGate"]));
    env.register_at(&gate_id, anchor_wasm::built("crew_gate").as_slice(), (vk_from(&env, &v), anchor.address.clone()));
    let gate = CrewGateClient::new(&env, &gate_id);
    let (issuer, owner) = (Address::generate(&env), Address::generate(&env));
    let escrow = escrow_at(&env, &Address::from_str(&env, str_of(&v, &["escrow"])), vec![&env, gate_id.clone()], vec![&env, owner.clone()]);

    let receipt = BytesN::from_array(&env, &[9; 32]);
    gate.issue(&issuer, &root_hex(&env, &v, "rootHex"), &receipt);
    assert!(anchor.anchored(&issuer, &receipt));
    let id = gate.open_period(&owner, &issuer, &1, &15, &20261207, &2, &escrow, &0);
    assert_eq!(id, BytesN::from_array(&env, &arr::<32>(str_of(&v, &["periodIdHex"]))));
    let op = case(&env, &v, "operator");
    let mate = case(&env, &v, "crewmate");
    assert_eq!(gate.submit(&id, &op.proof, &op.nullifier), 1);
    assert_eq!(gate.try_submit(&id, &op.proof, &op.nullifier), Err(Ok(Error::NullifierUsed)));
    assert_eq!(gate.try_submit(&id, &op.proof, &plus_r(&op.nullifier)), Err(Ok(Error::NullifierOutOfRange)));
    assert_eq!(gate.try_approve(&id), Err(Ok(Error::Incomplete)));
    assert_eq!(gate.submit(&id, &mate.proof, &mate.nullifier), 2);
    env.set_auths(&[]);
    gate.approve(&id);
    let m = MockEscrowClient::new(&env, &escrow).get_escrow().milestones.get(0).unwrap();
    assert_eq!(m.approvals.approved_by, vec![&env, gate_id.clone()]);
    let g = case(&env, &v, "operatorAtGate");
    assert!(gate.check(&issuer, &String::from_str(&env, "ramp-1"), &1, &15, &20261207, &g.proof, &g.nullifier));
}

// ---------------------------------------------------------------------------------------------
// Contexts

#[test]
fn period_context_and_gate_context_match_the_documented_byte_layout() {
    let t = setup();
    let env = &t.env;
    let addr = str_of(&t.v, &["crewGate"]);
    assert_eq!(addr.len(), 56);

    // By hand: sha256(address ASCII || "period" || the 32 bytes of the id), top byte zeroed.
    let mut p = Bytes::from_slice(env, addr.as_bytes());
    p.extend_from_slice(b"period");
    let id = t.vector_period();
    p.extend_from_array(&id.to_array());
    let mut want: [u8; 32] = env.crypto().sha256(&p).to_array();
    want[0] = 0;
    let got = t.gate.period_context(&id);
    assert_eq!(got.to_array(), want);
    // And the value the circuit vectors computed on their own.
    assert_eq!(got.to_array(), arr::<32>(str_of(&t.v, &["contextsHex", "period"])));

    // sha256(address || "gate" || gate id ASCII || date as u32 big-endian), top byte zeroed.
    let mut g = Bytes::from_slice(env, addr.as_bytes());
    g.extend_from_slice(b"gate");
    g.extend_from_slice(b"ramp-1");
    g.extend_from_array(&20261207u32.to_be_bytes());
    let mut want: [u8; 32] = env.crypto().sha256(&g).to_array();
    want[0] = 0;
    let got = t.gate.gate_context(&t.gate_name(), &20261207);
    assert_eq!(got.to_array(), want);
    assert_eq!(got.to_array(), arr::<32>(str_of(&t.v, &["contextsHex", "gate"])));

    let mut next = id.to_array();
    next[31] ^= 1;
    assert_ne!(t.gate.period_context(&BytesN::from_array(env, &next)), t.gate.period_context(&id));
}

// ---------------------------------------------------------------------------------------------
// Lifetime of what is written

#[test]
fn every_persistent_write_lives_at_least_1_000_000_ledgers() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    let op = t.case("operator");
    t.gate.submit(&id, &op.proof, &op.nullifier);
    t.gate.revoke(&t.issuer, &1, &root_hex(&t.env, &t.v, "rootAfterRevoking0Hex"));
    let gate_id = t.gate.address.clone();
    t.env.as_contract(&gate_id, || {
        let s = t.env.storage();
        assert!(s.instance().get_ttl() >= TTL, "instance");
        let keys = super::registry::keys(&t.env, &t.issuer, 1)
            .into_iter()
            .chain(super::period::keys(&t.env, &id, &op.nullifier));
        let mut n = 0;
        for k in keys {
            assert!(s.persistent().has(&k), "entry {n} missing");
            assert!(s.persistent().get_ttl(&k) >= TTL, "entry {n}");
            n += 1;
        }
        assert_eq!(n, 4);
    });
}

#[test]
fn submit_cost_is_reported() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    let op = t.case("operator");
    t.env.cost_estimate().budget().reset_unlimited();
    t.gate.submit(&id, &op.proof, &op.nullifier);
    let cpu = t.env.cost_estimate().budget().cpu_instruction_cost();
    let mem = t.env.cost_estimate().budget().memory_bytes_cost();
    std::println!("submit with six public inputs: cpu instructions {cpu}, memory bytes {mem}");
    assert!(cpu > 0);
}

#[path = "test_review.rs"]
mod review;

#[path = "test_second_set.rs"]
mod second_set;

#[path = "test_third_set.rs"]
mod third_set;
