// Anchors keyed by (signer, hash) and period ids derived from (escrow, milestone), with a third proof
// set (crew_gate/testdata/third-set.json, from circuits/scripts/third-set.mjs), whose ids and contexts
// were computed with Node's crypto, outside the Soroban host.
#![allow(clippy::too_many_arguments)]

use super::*;
use crate::{DataKey, Period};
use soroban_sdk::xdr;

fn third() -> serde_json::Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("testdata/third-set.json");
    serde_json::from_str(&std::fs::read_to_string(path).expect("testdata/third-set.json: run circuits/scripts/third-set.mjs")).unwrap()
}

/// (escrow, milestone) -> id, as the script computed it: sha256(escrow ASCII || milestone u32 BE).
struct Ids {
    a0: BytesN<32>,
    a1: BytesN<32>,
    b0: BytesN<32>,
    b1: BytesN<32>,
    c0: BytesN<32>,
    c1: BytesN<32>,
    escrow_b: std::string::String,
    escrow_c: std::string::String,
}

impl Ids {
    fn new(env: &Env) -> Ids {
        let n = third();
        let id = |k: &str| BytesN::from_array(env, &arr::<32>(str_of(&n, &["periodIdsHex", k])));
        Ids {
            a0: id("a0"),
            a1: id("a1"),
            b0: id("b0"),
            b1: id("b1"),
            c0: id("c0"),
            c1: id("c1"),
            escrow_b: str_of(&n, &["escrowB"]).into(),
            escrow_c: str_of(&n, &["escrowC"]).into(),
        }
    }
}

struct W {
    env: Env,
    v: serde_json::Value,
    gate: CrewGateClient<'static>,
    anchor: ReceiptAnchorClient<'static>,
    issuer: Address,
    owner: Address,
}

/// crew_gate and receipt_anchor, both from their built wasm, at the vectors' crew_gate address.
fn wasm_setup() -> W {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    env.ledger().with_mut(|l| {
        l.sequence_number = 1_000;
        l.max_entry_ttl = 3_110_400;
    });
    let v = vectors();
    let anchor = ReceiptAnchorClient::new(&env, &anchor_wasm::register(&env));
    let gate_id = Address::from_str(&env, str_of(&v, &["crewGate"]));
    env.register_at(&gate_id, anchor_wasm::built("crew_gate").as_slice(), (vk_from(&env, &v), anchor.address.clone()));
    W {
        gate: CrewGateClient::new(&env, &gate_id),
        anchor,
        issuer: Address::generate(&env),
        owner: Address::generate(&env),
        env,
        v,
    }
}

impl W {
    fn escrow(&self, at: &str) -> Address {
        let e = &self.env;
        escrow_at(e, &Address::from_str(e, at), vec![e, self.gate.address.clone()], vec![e, self.owner.clone()])
    }
    fn open(&self, escrow: &Address, hito: u32, cupos: u32) -> BytesN<32> {
        self.gate.open_period(&self.owner, &self.issuer, &1, &15, &20261207, &cupos, escrow, &hito)
    }
}

fn approvals(env: &Env, escrow: &Address, hito: u32) -> u32 {
    MockEscrowClient::new(env, escrow).get_escrow().milestones.get(hito).unwrap().approvals.approval_count
}

// ---------------------------------------------------------------------------------------------
// Period ids

#[test]
fn c2b_the_built_wasm_derives_the_ids_computed_outside_the_host_in_any_order() {
    let w = wasm_setup();
    w.env.mock_all_auths();
    let ids = Ids::new(&w.env);
    let a = w.escrow(str_of(&w.v, &["escrow"]));
    let b = w.escrow(&ids.escrow_b);
    let c = w.escrow(&ids.escrow_c);
    // Scrambled order, milestones mixed.
    assert_eq!(w.open(&c, 1, 3), ids.c1.clone());
    assert_eq!(w.open(&a, 1, 3), ids.a1.clone());
    assert_eq!(w.open(&b, 0, 3), ids.b0.clone());
    assert_eq!(w.open(&c, 0, 3), ids.c0.clone());
    assert_eq!(w.open(&b, 1, 3), ids.b1.clone());
    assert_eq!(w.open(&a, 0, 3), ids.a0.clone());
    assert_eq!(ids.a0.clone(), BytesN::from_array(&w.env, &arr::<32>(str_of(&w.v, &["periodIdHex"]))));
    assert_eq!(str_of(&third(), &["escrowA"]), str_of(&w.v, &["escrow"]));
    // Each id reads back its own escrow and milestone.
    for (id, e, h) in [(ids.a0.clone(), &a, 0), (ids.a1.clone(), &a, 1), (ids.b0.clone(), &b, 0), (ids.b1.clone(), &b, 1), (ids.c0.clone(), &c, 0), (ids.c1.clone(), &c, 1)] {
        let p = w.gate.period(&id);
        assert_eq!((p.escrow, p.hito), (e.clone(), h), "period {:?}", id.to_array());
    }
    // The contexts of the derived ids, as computed outside the host (the high id included).
    let n = third();
    assert_eq!(w.gate.period_context(&ids.b0).to_array(), arr::<32>(str_of(&n, &["vectorContextsHex", "b0"])));
    assert_eq!(w.gate.period_context(&ids.c1).to_array(), arr::<32>(str_of(&n, &["vectorContextsHex", "c1"])));
    assert_eq!(w.gate.period_context(&ids.a0).to_array(), arr::<32>(str_of(&n, &["vectorContextsHex", "a0"])));
    assert_eq!(w.gate.period_context(&ids.a0.clone()).to_array(), arr::<32>(str_of(&w.v, &["contextsHex", "period"])));
}

#[test]
fn c2b_the_same_escrow_and_milestone_by_another_release_signer_is_refused_and_overwrites_nothing() {
    let w = wasm_setup();
    w.env.mock_all_auths();
    let e = &w.env;
    let second_owner = Address::generate(e);
    let second_issuer = Address::generate(e);
    let escrow = escrow_at(
        e,
        &Address::from_str(e, str_of(&w.v, &["escrow"])),
        vec![e, w.gate.address.clone()],
        vec![e, w.owner.clone(), second_owner.clone()],
    );
    w.gate.issue(&w.issuer, &root_hex(e, &w.v, "rootHex"), &BytesN::from_array(e, &[7; 32]));
    let id = w.open(&escrow, 0, 3);
    let op = case(e, &w.v, "operator");
    assert_eq!(w.gate.submit(&id, &op.proof, &op.nullifier), 1);
    let before = w.gate.period(&id);
    // Another legitimate release signer, other issuer, other parameters: the entry is not replaced.
    assert_eq!(
        w.gate.try_open_period(&second_owner, &second_issuer, &2, &1, &20270101, &1, &escrow, &0),
        Err(Ok(Error::PeriodExists))
    );
    assert_eq!(w.gate.try_open_period(&w.owner, &w.issuer, &1, &15, &20261207, &3, &escrow, &0), Err(Ok(Error::PeriodExists)));
    assert_eq!(w.gate.period(&id), before);
    assert_eq!(before.count, 1);
    // The nullifier of the first period is still spent.
    assert_eq!(w.gate.try_submit(&id, &op.proof, &op.nullifier), Err(Ok(Error::NullifierUsed)));
}

/// What an id collision would buy, now a sha256 preimage. It is planted: an attacker's period sits at
/// the id of the victim's (escrow, milestone) before the victim opens.
#[test]
fn c2b_a_planted_id_collision_blocks_the_victims_period_but_never_approves_the_victims_escrow() {
    let w = wasm_setup();
    w.env.mock_all_auths();
    let e = &w.env;
    let ids = Ids::new(e);
    let victim = w.escrow(str_of(&w.v, &["escrow"]));
    let fake = w.escrow(&ids.escrow_b); // stands for the escrow whose id collides
    w.gate.issue(&w.issuer, &root_hex(e, &w.v, "rootHex"), &BytesN::from_array(e, &[7; 32]));
    // The attacker copies the victim's public parameters, so the victim's proofs fit.
    let planted = Period {
        issuer: w.issuer.clone(),
        equipo: 1,
        mascara: 15,
        fecha_control: 20261207,
        cupos: 2,
        count: 0,
        approved: false,
        escrow: fake.clone(),
        hito: 0,
    };
    e.as_contract(&w.gate.address, || e.storage().persistent().set(&DataKey::Period(ids.a0.clone()), &planted));

    // The victim is blocked for good: there is no admin and no way to clear the entry.
    assert_eq!(w.gate.try_open_period(&w.owner, &w.issuer, &1, &15, &20261207, &2, &victim, &0), Err(Ok(Error::PeriodExists)));
    // What the victim reads at its own id names another escrow: a reader that compares sees it.
    assert_ne!(w.gate.period(&ids.a0.clone()).escrow, victim);
    // The context is that of the id, so the victim's proofs do count, on the attacker's period...
    let op = case(e, &w.v, "operator");
    let mate = case(e, &w.v, "crewmate");
    assert_eq!(w.gate.submit(&ids.a0.clone(), &op.proof, &op.nullifier), 1);
    assert_eq!(w.gate.submit(&ids.a0.clone(), &mate.proof, &mate.nullifier), 2);
    w.gate.approve(&ids.a0.clone());
    // ...and the approval goes to the attacker's escrow. The victim's milestone is never approved.
    assert_eq!(approvals(e, &fake, 0), 1);
    assert_eq!(approvals(e, &victim, 0), 0);
    assert_eq!(approvals(e, &victim, 1), 0);
    // The victim's other milestone is still free.
    assert_eq!(w.open(&victim, 1, 2), ids.a1.clone());
}

fn contract_data(env: &Env) -> std::collections::BTreeMap<std::string::String, std::string::String> {
    env.to_ledger_snapshot()
        .ledger_entries
        .iter()
        .filter_map(|(k, (entry, _ttl))| match k.as_ref() {
            // The signer's own auth nonce is written too; it belongs to that signer, not to crew_gate.
            xdr::LedgerKey::ContractData(d) if !matches!(d.key, xdr::ScVal::LedgerKeyNonce(_)) => Some((std::format!("{k:?}"), std::format!("{:?}", entry.data))),
            _ => None,
        })
        .collect()
}

#[test]
fn c2b_open_period_writes_only_its_own_entry_and_leaves_the_instance_as_it_was() {
    let w = wasm_setup();
    w.env.mock_all_auths();
    let a = w.escrow(str_of(&w.v, &["escrow"]));
    let b = w.escrow("CDUBTZ3FVTGO455LYE2EWUZGSWGZZ7E53BMFYNOCX3DIPVLGA2KXMFTS");
    let before = contract_data(&w.env);
    w.open(&a, 0, 3);
    let res = w.env.cost_estimate().resources();
    std::println!("open_period resources: {res:?}");
    let mid = contract_data(&w.env);
    w.open(&b, 0, 3);
    let after = contract_data(&w.env);
    type M = std::collections::BTreeMap<std::string::String, std::string::String>;
    let changed = |x: &M, y: &M| {
        let mut out = std::vec::Vec::new();
        for (k, val) in y {
            if x.get(k) != Some(val) {
                out.push(k.clone());
            }
        }
        assert_eq!(x.len() + out.len(), y.len(), "an existing entry was rewritten: {out:?}");
        out
    };
    let first = changed(&before, &mid);
    let second = changed(&mid, &after);
    assert_eq!(first.len(), 1, "{first:?}");
    assert_eq!(second.len(), 1, "{second:?}");
    assert_ne!(first, second, "two periods share an entry");
    assert!(first[0].contains("Period") && second[0].contains("Period"), "{first:?} {second:?}");
    // Two ledger writes in all: Period(id) and the nonce of the owner who signed.
    assert_eq!(res.write_entries, 2, "open_period writes its period and the signer's nonce");
}

// ---------------------------------------------------------------------------------------------
// Anchors by (signer, hash)

#[test]
fn c2b_the_anchor_signed_inside_issue_cannot_be_spent_alone_and_a_squatter_changes_nothing() {
    let w = wasm_setup();
    let e = &w.env;
    let root = root_hex(e, &w.v, "rootHex");
    let h = BytesN::from_array(e, &[0x51; 32]);
    let squatter = Address::generate(e);
    let third = Address::generate(e);

    // The squatter anchors the hash under its own address, with its own exact signature...
    let own = MockAuthInvoke {
        contract: &w.anchor.address,
        fn_name: "anchor",
        args: (squatter.clone(), h.clone()).into_val(e),
        sub_invokes: &[],
    };
    e.mock_auths(&[MockAuth { address: &squatter, invoke: &own }]);
    w.anchor.anchor(&squatter, &h);
    // ...and that signature does not anchor it under the issuer.
    assert!(w.anchor.try_anchor(&w.issuer, &h).is_err());
    assert!(!w.anchor.anchored(&w.issuer, &h));

    // The issuer signs issue with its nested anchor. That tree does not authorize a bare anchor.
    let nested = [MockAuthInvoke {
        contract: &w.anchor.address,
        fn_name: "anchor",
        args: (w.issuer.clone(), h.clone()).into_val(e),
        sub_invokes: &[],
    }];
    let full = MockAuthInvoke {
        contract: &w.gate.address,
        fn_name: "issue",
        args: (w.issuer.clone(), root.clone(), h.clone()).into_val(e),
        sub_invokes: &nested,
    };
    e.mock_auths(&[MockAuth { address: &w.issuer, invoke: &full }]);
    assert!(w.anchor.try_anchor(&w.issuer, &h).is_err(), "the nested anchor was spent on its own");
    assert!(!w.anchor.anchored(&w.issuer, &h));
    e.mock_auths(&[MockAuth { address: &w.issuer, invoke: &full }]);
    w.gate.issue(&w.issuer, &root, &h);

    assert_eq!(w.gate.current_root(&w.issuer), Some(root));
    assert!(w.anchor.anchored(&w.issuer, &h));
    assert!(w.anchor.anchored(&squatter, &h));
    assert!(!w.anchor.anchored(&third, &h));
    assert!(!w.anchor.anchored(&w.gate.address, &h), "crew_gate is not the signer of an issue");
}

#[test]
fn c2b_only_the_issuer_itself_can_make_its_issue_fail_with_already_anchored() {
    let w = wasm_setup();
    w.env.mock_all_auths();
    let e = &w.env;
    let root = root_hex(e, &w.v, "rootHex");
    let h = BytesN::from_array(e, &[0x52; 32]);
    // Twenty strangers anchor the hash first.
    for _ in 0..20 {
        w.anchor.anchor(&Address::generate(e), &h);
    }
    // The issuer anchors it directly, then tries to issue with it: its own pair is taken.
    w.anchor.anchor(&w.issuer, &h);
    assert_eq!(w.gate.try_issue(&w.issuer, &root, &h), Err(Ok(Error::AlreadyAnchored)));
    assert_eq!(w.gate.current_root(&w.issuer), None, "a failed issue published a root");
    // Another issuer with the same receipt hash is not blocked by any of that.
    let other = Address::generate(e);
    w.gate.issue(&other, &root, &h);
    assert_eq!(w.gate.current_root(&other), Some(root));
}

// ---------------------------------------------------------------------------------------------
// Third set: proofs for another crew_gate address and for periods on milestones of escrows B and C.


fn new_case(env: &Env, n: &serde_json::Value, name: &str) -> (Proof, BytesN<32>) {
    let c = n["cases"].as_array().unwrap().iter().find(|c| c["name"] == name).unwrap();
    let s = &c["soroban"];
    (
        Proof {
            a: Bn254G1Affine::from_array(env, &arr::<64>(s["a"].as_str().unwrap())),
            b: Bn254G2Affine::from_array(env, &arr::<128>(s["b"].as_str().unwrap())),
            c: Bn254G1Affine::from_array(env, &arr::<64>(s["c"].as_str().unwrap())),
        },
        BytesN::from_array(env, &arr::<32>(c["nullifierHex"].as_str().unwrap())),
    )
}

#[test]
fn c2b_new_set_proofs_count_only_in_the_period_of_their_escrow_and_milestone() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    env.ledger().with_mut(|l| {
        l.sequence_number = 1_000;
        l.max_entry_ttl = 3_110_400;
    });
    env.mock_all_auths();
    let e = &env;
    let v = vectors();
    let n = third();
    let ids = Ids::new(e);
    let anchor = anchor_wasm::register(e);
    let gate_id = Address::from_str(e, str_of(&n, &["crewGate"]));
    e.register_at(&gate_id, anchor_wasm::built("crew_gate").as_slice(), (vk_from(e, &v), anchor));
    let gate = CrewGateClient::new(e, &gate_id);
    let (issuer, owner) = (Address::generate(e), Address::generate(e));
    let esc = |at: &str| escrow_at(e, &Address::from_str(e, at), vec![e, gate_id.clone()], vec![e, owner.clone()]);
    let (b, c) = (esc(&ids.escrow_b), esc(&ids.escrow_c));
    gate.issue(&issuer, &BytesN::from_array(e, &arr::<32>(str_of(&n, &["rootHex"]))), &BytesN::from_array(e, &[3; 32]));

    let c1 = gate.open_period(&owner, &issuer, &3, &5, &20270110, &2, &c, &1);
    let b0 = gate.open_period(&owner, &issuer, &3, &5, &20270110, &2, &b, &0);
    let b1 = gate.open_period(&owner, &issuer, &1, &3, &20270110, &1, &b, &1);
    assert_eq!((&c1, &b0, &b1), (&ids.c1, &ids.b0, &ids.b1));
    for (k, id) in [("c1", &c1), ("b0", &b0), ("b1", &b1)] {
        assert_eq!(gate.period_context(id).to_array(), arr::<32>(str_of(&n, &["contextsHex", k])), "context {k}");
    }
    let (x_c1, nx_c1) = new_case(e, &n, "x_c1");
    let (y_c1, ny_c1) = new_case(e, &n, "y_c1");
    let (x_b0, nx_b0) = new_case(e, &n, "x_b0");
    let (sw, nsw) = new_case(e, &n, "swapped_b1");

    // A proof of one period does not count in another, in either direction.
    assert_eq!(gate.try_submit(&c1, &x_b0, &nx_b0), Err(Ok(Error::InvalidProof)));
    assert_eq!(gate.try_submit(&b0, &x_c1, &nx_c1), Err(Ok(Error::InvalidProof)));
    assert_eq!(gate.try_submit(&b1, &x_c1, &nx_c1), Err(Ok(Error::InvalidProof)));
    // equipo and mascara swapped between the proof and the period.
    assert_eq!(gate.try_submit(&b1, &sw, &nsw), Err(Ok(Error::InvalidProof)));
    assert_eq!((gate.period(&c1).count, gate.period(&b0).count, gate.period(&b1).count), (0, 0, 0));

    // Period c1 fills and approves milestone 1 of its escrow, and only that.
    assert_eq!(gate.submit(&c1, &x_c1, &nx_c1), 1);
    assert_eq!(gate.try_submit(&c1, &x_c1, &nx_c1), Err(Ok(Error::NullifierUsed)));
    assert_eq!(gate.submit(&c1, &y_c1, &ny_c1), 2);
    gate.approve(&c1);
    assert_eq!((approvals(e, &c, 1), approvals(e, &c, 0)), (1, 0));
    assert_eq!((approvals(e, &b, 0), approvals(e, &b, 1)), (0, 0));
    // The same person counts once in the other period, with another nullifier.
    assert_ne!(nx_b0, nx_c1);
    assert_eq!(gate.submit(&b0, &x_b0, &nx_b0), 1);
    assert_eq!(gate.try_approve(&b0), Err(Ok(Error::Incomplete)));
}


// ---------------------------------------------------------------------------------------------
// Fixed ids and contexts, computed with Python's hashlib, outside the host and outside the repo's
// scripts, so an error shared by circuits/scripts/lib.mjs and the contract would still show here.

const PY_ID_A0: &str = "68787c8f2dc05388ea6cdb4973111eec7084b3a38755712cc451447b3b44cdc6";
const PY_ID_C1: &str = "e3ab510ec5d4f13c24925b27bda5dfd07ceba104705a3dba5e694135d158d8c5";
const PY_CTX_A0: &str = "00bbc1aebc80fd93b319ea23516563ab8541baa3323f1f419ecc7f4d05983a3e";
const PY_CTX_C1: &str = "0053e7bd8c87d43e5a2b6e504005a959cc9af6aae383ddd8c1babba08f061935";

#[test]
fn c2c_the_built_wasm_gives_the_ids_and_contexts_python_computed() {
    let w = wasm_setup();
    w.env.mock_all_auths();
    let a = w.escrow(str_of(&w.v, &["escrow"]));
    let c = w.escrow("CAYCLZKFH5XK5IPZK7CAWHRPKX2MSKXVRRPEYZTQFVHATBAGRG3IUPZ7");
    let c1 = w.open(&c, 1, 3);
    let a0 = w.open(&a, 0, 3);
    assert_eq!(a0.to_array(), arr::<32>(PY_ID_A0));
    assert_eq!(c1.to_array(), arr::<32>(PY_ID_C1));
    assert_eq!(w.gate.period_context(&a0).to_array(), arr::<32>(PY_CTX_A0));
    assert_eq!(w.gate.period_context(&c1).to_array(), arr::<32>(PY_CTX_C1));
}

#[test]
fn c2c_every_byte_of_the_id_enters_the_context_and_the_storage_key() {
    let w = wasm_setup();
    w.env.mock_all_auths();
    let e = &w.env;
    let a = w.escrow(str_of(&w.v, &["escrow"]));
    w.gate.issue(&w.issuer, &root_hex(e, &w.v, "rootHex"), &BytesN::from_array(e, &[7; 32]));
    let id = w.open(&a, 0, 2);
    let op = case(e, &w.v, "operator");
    let base = w.gate.period_context(&id).to_array();
    let mut seen = std::collections::BTreeSet::new();
    seen.insert(base);
    for i in 0..32 {
        let mut other = id.to_array();
        other[i] ^= 0x80;
        let other = BytesN::from_array(e, &other);
        let c = w.gate.period_context(&other).to_array();
        assert_eq!(c[0], 0, "byte {i}");
        assert!(seen.insert(c), "flipping byte {i} of the id left the context as another one");
        // Neither a read nor a write reaches the open period through a neighbour id.
        assert_eq!(w.gate.try_period(&other), Err(Ok(Error::NoPeriod)), "byte {i}");
        assert_eq!(w.gate.try_is_complete(&other), Err(Ok(Error::NoPeriod)), "byte {i}");
        assert_eq!(w.gate.try_approve(&other), Err(Ok(Error::NoPeriod)), "byte {i}");
        assert_eq!(w.gate.try_submit(&other, &op.proof, &op.nullifier), Err(Ok(Error::NoPeriod)), "byte {i}");
    }
    assert_eq!(seen.len(), 33);
    assert_eq!(w.gate.period(&id).count, 0);
}

/// Twin periods planted with the victim's exact terms at ids that share the first 8 bytes, the
/// last 24 bytes, or all but one bit with the real id: the proofs made for the real id count in none.
#[test]
fn c2c_a_proof_does_not_count_in_a_period_whose_id_shares_a_prefix_or_a_suffix() {
    let w = wasm_setup();
    w.env.mock_all_auths();
    let e = &w.env;
    let a = w.escrow(str_of(&w.v, &["escrow"]));
    w.gate.issue(&w.issuer, &root_hex(e, &w.v, "rootHex"), &BytesN::from_array(e, &[7; 32]));
    let id = w.open(&a, 0, 2);
    let real = w.gate.period(&id);
    let op = case(e, &w.v, "operator");
    let mate = case(e, &w.v, "crewmate");
    let raw = id.to_array();
    let mut same_first_8 = raw;
    for b in same_first_8[8..].iter_mut() {
        *b = !*b;
    }
    let mut zero_tail = [0u8; 32];
    zero_tail[..8].copy_from_slice(&raw[..8]);
    let mut same_last_24 = raw;
    for b in same_last_24[..8].iter_mut() {
        *b = !*b;
    }
    let mut one_bit = raw;
    one_bit[31] ^= 1;
    let mut first_8_at_the_end = [0u8; 32];
    first_8_at_the_end[24..].copy_from_slice(&raw[..8]);
    for (name, twin) in [("first 8", same_first_8), ("zero tail", zero_tail), ("last 24", same_last_24), ("one bit", one_bit), ("u64 widened", first_8_at_the_end)] {
        let twin = BytesN::from_array(e, &twin);
        e.as_contract(&w.gate.address, || e.storage().persistent().set(&DataKey::Period(twin.clone()), &real));
        assert_eq!(w.gate.try_submit(&twin, &op.proof, &op.nullifier), Err(Ok(Error::InvalidProof)), "{name}");
        assert_eq!(w.gate.try_submit(&twin, &mate.proof, &mate.nullifier), Err(Ok(Error::InvalidProof)), "{name}");
        assert_eq!(w.gate.period(&twin).count, 0, "{name}");
        assert_eq!(w.gate.try_approve(&twin), Err(Ok(Error::Incomplete)), "{name}");
    }
    // The real one fills; a nullifier spent there is not spent in the twins (keyed by the whole id).
    assert_eq!(w.gate.submit(&id, &op.proof, &op.nullifier), 1);
    assert_eq!(w.gate.submit(&id, &mate.proof, &mate.nullifier), 2);
    assert_eq!(w.gate.try_submit(&BytesN::from_array(e, &one_bit), &op.proof, &op.nullifier), Err(Ok(Error::InvalidProof)));
    w.gate.approve(&id);
    assert_eq!(approvals(e, &a, 0), 1);
}

/// The built wasm takes the id only as exactly 32 bytes: nothing shorter is padded, nothing longer cut,
/// and the old u64 is not accepted.
#[test]
fn c2c_the_built_wasm_refuses_an_id_that_is_not_32_bytes() {
    use soroban_sdk::{Bytes, IntoVal, Symbol, Val};
    let w = wasm_setup();
    w.env.mock_all_auths();
    let e = &w.env;
    let a = w.escrow(str_of(&w.v, &["escrow"]));
    let id = w.open(&a, 0, 2);
    let raw = id.to_array();
    let call = |f: &str, arg: Val| e.try_invoke_contract::<Val, soroban_sdk::Error>(&w.gate.address, &Symbol::new(e, f), vec![e, arg]);
    for f in ["period", "is_complete", "approve", "period_context"] {
        // Control: the 32-byte id reaches the function (approve answers Incomplete, a contract error).
        let ok = call(f, id.clone().into_val(e));
        if f == "approve" {
            assert_eq!(ok.err(), Some(Ok(soroban_sdk::Error::from_contract_error(Error::Incomplete as u32))), "control {f}");
        } else {
            assert!(ok.is_ok(), "control {f}");
        }
        for n in [0usize, 8, 31] {
            assert!(call(f, Bytes::from_slice(e, &raw[..n]).into_val(e)).is_err(), "{f} took {n} bytes");
        }
        let mut long = std::vec::Vec::from(raw);
        long.push(0);
        assert!(call(f, Bytes::from_slice(e, &long).into_val(e)).is_err(), "{f} took 33 bytes");
        let as_u64 = u64::from_be_bytes(raw[..8].try_into().unwrap());
        assert!(call(f, as_u64.into_val(e)).is_err(), "{f} took a u64");
    }
    let op = case(e, &w.v, "operator");
    for n in [8usize, 31] {
        let r = e.try_invoke_contract::<Val, soroban_sdk::Error>(
            &w.gate.address,
            &Symbol::new(e, "submit"),
            vec![e, Bytes::from_slice(e, &raw[..n]).into_val(e), op.proof.clone().into_val(e), op.nullifier.clone().into_val(e)],
        );
        assert!(r.is_err(), "submit took {n} bytes");
    }
    assert_eq!(w.gate.period(&id).count, 0);
}
