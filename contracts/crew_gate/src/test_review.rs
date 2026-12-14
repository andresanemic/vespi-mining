// Attacks from the independent review of C2 (its round 2), adapted to anchors keyed by
// (signer, hash) and to period ids derived from the escrow and the milestone.
#![allow(clippy::too_many_arguments)]

use super::*;
use crate::{DataKey, Period};
use soroban_sdk::{xdr, Val};

// ---------------------------------------------------------------------------------------------
// helpers

fn auth_for<'a>(who: &'a Address, invoke: &'a MockAuthInvoke<'a>) -> MockAuth<'a> {
    MockAuth { address: who, invoke }
}

/// Persistent contract-data entries of one contract in the ledger snapshot.
fn persistent_entries(env: &Env, contract: &Address) -> usize {
    let want: xdr::ScAddress = contract.into();
    env.to_ledger_snapshot()
        .ledger_entries
        .iter()
        .filter(|(k, _)| match k.as_ref() {
            xdr::LedgerKey::ContractData(d) => {
                d.contract == want
                    && d.durability == xdr::ContractDataDurability::Persistent
                    && d.key != xdr::ScVal::LedgerKeyContractInstance
            }
            _ => false,
        })
        .count()
}

fn all_entries(env: &Env) -> usize {
    env.to_ledger_snapshot().ledger_entries.len()
}

// A hostile "escrow": answers get_escrow with whatever it was given, tries to re-enter crew_gate from
// both entry points and tries to spend crew_gate's authority on a victim escrow.
#[contract]
pub struct EvilEscrow;

#[contractimpl]
impl EvilEscrow {
    pub fn arm(env: Env, escrow: Escrow, gate: Address, victim: Address, period: BytesN<32>) {
        let s = env.storage().instance();
        s.set(&symbol_short!("e"), &escrow);
        s.set(&symbol_short!("g"), &gate);
        s.set(&symbol_short!("v"), &victim);
        s.set(&symbol_short!("p"), &period);
    }

    pub fn get_escrow(env: Env) -> Escrow {
        let s = env.storage().instance();
        if let Some(gate) = s.get::<_, Address>(&symbol_short!("g")) {
            let r = env.try_invoke_contract::<Val, soroban_sdk::Error>(
                &gate,
                &Symbol::new(&env, "period_context"),
                vec![&env, BytesN::from_array(&env, &[1u8; 32]).into_val(&env)],
            );
            s.set(&symbol_short!("re_get"), &r.is_ok());
            if let Some(victim) = s.get::<_, Address>(&symbol_short!("v")) {
                let c = env.try_invoke_contract::<Val, soroban_sdk::Error>(&victim, &Symbol::new(&env, "get_escrow"), Vec::new(&env));
                s.set(&symbol_short!("ctl"), &c.is_ok());
            }
        }
        s.get(&symbol_short!("e")).unwrap()
    }

    pub fn approve_milestones(env: Env, _milestone_indices: Vec<u32>, approver: Address) {
        let s = env.storage().instance();
        let gate: Address = s.get(&symbol_short!("g")).unwrap();
        let victim: Address = s.get(&symbol_short!("v")).unwrap();
        let period: BytesN<32> = s.get(&symbol_short!("p")).unwrap();
        let re = env.try_invoke_contract::<Val, soroban_sdk::Error>(
            &gate,
            &Symbol::new(&env, "approve"),
            vec![&env, period.into_val(&env)],
        );
        s.set(&symbol_short!("re_app"), &re.is_ok());
        let stolen = env.try_invoke_contract::<Val, soroban_sdk::Error>(
            &victim,
            &Symbol::new(&env, "approve_milestones"),
            vec![&env, vec![&env, 0u32].into_val(&env), approver.into_val(&env)],
        );
        s.set(&symbol_short!("stolen"), &stolen.is_ok());
    }

    pub fn flag(env: Env, name: Symbol) -> Option<bool> {
        env.storage().instance().get(&name)
    }
}

fn escrow_value(env: &Env, approvers: Vec<Address>, release_signers: Vec<Address>) -> Escrow {
    let contractor = Address::generate(env);
    Escrow {
        description: String::from_str(env, "x"),
        engagement_id: String::from_str(env, "x"),
        milestones: vec![env, milestone(env, &contractor)],
        platform_fee: 0,
        receiver_memo: 0,
        roles: Roles {
            admin: Address::generate(env),
            approvers,
            dispute_resolvers: Vec::new(env),
            observers: Vec::new(env),
            platform: Address::generate(env),
            release_signers,
            service_providers: vec![env, contractor],
        },
        title: String::from_str(env, "x"),
        trustline: Trustline { address: Address::generate(env) },
    }
}

// ---------------------------------------------------------------------------------------------
// Round 2 — authorization

#[test]
fn r2_anchor_signed_by_another_address_fails() {
    let t = setup();
    let victim = Address::generate(&t.env);
    let attacker = Address::generate(&t.env);
    let h = t.receipt(0x41);
    let inv = MockAuthInvoke {
        contract: &t.anchor.address,
        fn_name: "anchor",
        args: (victim.clone(), h.clone()).into_val(&t.env),
        sub_invokes: &[],
    };
    t.env.mock_auths(&[auth_for(&attacker, &inv)]);
    assert!(t.anchor.try_anchor(&victim, &h).is_err());
    assert!(!t.anchor.anchored(&victim, &h));
    // The victim's own signature for another hash does not cover this one either.
    let other = MockAuthInvoke {
        contract: &t.anchor.address,
        fn_name: "anchor",
        args: (victim.clone(), t.receipt(0x42)).into_val(&t.env),
        sub_invokes: &[],
    };
    t.env.mock_auths(&[auth_for(&victim, &other)]);
    assert!(t.anchor.try_anchor(&victim, &h).is_err());
    assert!(!t.anchor.anchored(&victim, &h));
}

#[test]
fn r2_issue_needs_the_issuer_to_sign_the_nested_anchor_too() {
    let t = setup();
    let root = t.root();
    let h = t.receipt(0x43);
    // Signed: issue only, without the anchor sub-invocation.
    let only_issue = MockAuthInvoke {
        contract: &t.gate.address,
        fn_name: "issue",
        args: (t.issuer.clone(), root.clone(), h.clone()).into_val(&t.env),
        sub_invokes: &[],
    };
    t.env.mock_auths(&[auth_for(&t.issuer, &only_issue)]);
    assert!(t.gate.try_issue(&t.issuer, &root, &h).is_err());
    assert_eq!(t.gate.current_root(&t.issuer), None);
    assert!(!t.anchor.anchored(&t.issuer, &h));
    // Signed exactly: issue with its anchor. No mock_all_auths.
    let nested = [MockAuthInvoke {
        contract: &t.anchor.address,
        fn_name: "anchor",
        args: (t.issuer.clone(), h.clone()).into_val(&t.env),
        sub_invokes: &[],
    }];
    let full = MockAuthInvoke {
        contract: &t.gate.address,
        fn_name: "issue",
        args: (t.issuer.clone(), root.clone(), h.clone()).into_val(&t.env),
        sub_invokes: &nested,
    };
    t.env.mock_auths(&[auth_for(&t.issuer, &full)]);
    t.gate.issue(&t.issuer, &root, &h);
    assert_eq!(t.gate.current_root(&t.issuer), Some(root));
    assert!(t.anchor.anchored(&t.issuer, &h));
}

#[test]
fn r2_a_signature_for_one_root_does_not_publish_another() {
    let t = setup();
    let h = t.receipt(0x44);
    let signed_root = t.root();
    let other_root = root_hex(&t.env, &t.v, "rootAfterRevoking0Hex");
    let nested = [MockAuthInvoke {
        contract: &t.anchor.address,
        fn_name: "anchor",
        args: (t.issuer.clone(), h.clone()).into_val(&t.env),
        sub_invokes: &[],
    }];
    let full = MockAuthInvoke {
        contract: &t.gate.address,
        fn_name: "issue",
        args: (t.issuer.clone(), signed_root.clone(), h.clone()).into_val(&t.env),
        sub_invokes: &nested,
    };
    t.env.mock_auths(&[auth_for(&t.issuer, &full)]);
    assert!(t.gate.try_issue(&t.issuer, &other_root, &h).is_err());
    assert_eq!(t.gate.current_root(&t.issuer), None);
}

#[test]
fn r2_open_period_signed_by_another_address_fails() {
    let t = setup();
    let attacker = Address::generate(&t.env);
    let escrow = t.good_escrow();
    let args = (t.owner.clone(), t.issuer.clone(), 1u32, 15u32, 20261207u32, 1u32, escrow.clone(), 0u32);
    let inv = MockAuthInvoke { contract: &t.gate.address, fn_name: "open_period", args: args.into_val(&t.env), sub_invokes: &[] };
    t.env.mock_auths(&[auth_for(&attacker, &inv)]);
    assert!(t.gate.try_open_period(&t.owner, &t.issuer, &1, &15, &20261207, &1, &escrow, &0).is_err());
    assert_eq!(t.gate.try_period(&t.vector_period()), Err(Ok(Error::NoPeriod)));
    // The attacker signing as itself on the victim's escrow: it is not a release signer.
    let args = (attacker.clone(), attacker.clone(), 1u32, 15u32, 20261207u32, 1u32, escrow.clone(), 0u32);
    let inv = MockAuthInvoke { contract: &t.gate.address, fn_name: "open_period", args: args.into_val(&t.env), sub_invokes: &[] };
    t.env.mock_auths(&[auth_for(&attacker, &inv)]);
    assert_eq!(
        t.gate.try_open_period(&attacker, &attacker, &1, &15, &20261207, &1, &escrow, &0),
        Err(Ok(Error::OwnerCannotRelease))
    );
    // The owner's signature for 3 slots does not open a period with 1.
    let args = (t.owner.clone(), t.issuer.clone(), 1u32, 15u32, 20261207u32, 3u32, escrow.clone(), 0u32);
    let inv = MockAuthInvoke { contract: &t.gate.address, fn_name: "open_period", args: args.into_val(&t.env), sub_invokes: &[] };
    t.env.mock_auths(&[auth_for(&t.owner, &inv)]);
    assert!(t.gate.try_open_period(&t.owner, &t.issuer, &1, &15, &20261207, &1, &escrow, &0).is_err());
    assert_eq!(t.gate.open_period(&t.owner, &t.issuer, &1, &15, &20261207, &3, &escrow, &0), t.vector_period());
}

#[test]
fn r2_revoke_of_one_issuer_leaves_another_issuer_alone() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let other = Address::generate(&t.env);
    let after = root_hex(&t.env, &t.v, "rootAfterRevoking0Hex");
    t.gate.issue(&other, &after, &t.receipt(0x46));
    t.gate.revoke(&other, &0, &t.receipt(0x47));
    assert!(t.gate.is_revoked(&other, &0));
    assert!(!t.gate.is_revoked(&t.issuer, &0));
    assert_eq!(t.gate.current_root(&t.issuer), Some(t.root()));
}

#[test]
fn r2_submit_check_and_approve_need_no_signature() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, escrow) = t.open(1);
    t.env.set_auths(&[]);
    let op = t.case("operator");
    assert_eq!(t.gate.submit(&id, &op.proof, &op.nullifier), 1);
    assert!(t.env.auths().is_empty());
    let g = t.case("operatorAtGate");
    assert!(t.gate.check(&t.issuer, &t.gate_name(), &1, &15, &20261207, &g.proof, &g.nullifier));
    t.gate.approve(&id);
    let m = MockEscrowClient::new(&t.env, &escrow).get_escrow().milestones.get(0).unwrap();
    assert_eq!(m.approvals.approval_count, 1);
}

// ---------------------------------------------------------------------------------------------
// Round 2 — the escrow

#[test]
fn r2_degenerate_approver_lists_are_refused() {
    let t = setup();
    t.env.mock_all_auths();
    let e = &t.env;
    let g = t.gate.address.clone();
    let twice = escrow_with(e, vec![e, g.clone(), g.clone()], vec![e, t.owner.clone()]);
    let none = escrow_with(e, Vec::new(e), vec![e, t.owner.clone()]);
    for esc in [twice, none] {
        assert_eq!(
            t.gate.try_open_period(&t.owner, &t.issuer, &1, &15, &20261207, &1, &esc, &0),
            Err(Ok(Error::NotSoleApprover))
        );
    }
    let nobody = escrow_with(e, vec![e, g], Vec::new(e));
    assert_eq!(
        t.gate.try_open_period(&t.owner, &t.issuer, &1, &15, &20261207, &1, &nobody, &0),
        Err(Ok(Error::OwnerCannotRelease))
    );
}

#[test]
fn r2_a_hostile_escrow_cannot_reenter_nor_spend_crew_gate_authority() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let e = &t.env;
    // The victim: an honest escrow of another visit, crew_gate its sole approver, with an open period.
    let victim_owner = Address::generate(e);
    let victim = escrow_with(e, vec![e, t.gate.address.clone()], vec![e, victim_owner.clone()]);
    let victim_period = t.gate.open_period(&victim_owner, &t.issuer, &1, &15, &20261207, &3, &victim, &0);

    // The attacker's contract says it is an escrow that the attacker releases.
    let attacker = Address::generate(e);
    let evil = e.register(EvilEscrow, ());
    let evil_c = EvilEscrowClient::new(e, &evil);
    let lie = escrow_value(e, vec![e, t.gate.address.clone()], vec![e, attacker.clone()]);
    evil_c.arm(&lie, &t.gate.address, &victim, &victim_period);
    let own = t.gate.open_period(&attacker, &t.issuer, &1, &15, &20261207, &1, &evil, &0);
    assert_ne!(own, victim_period);
    std::println!("re-entry from get_escrow succeeded: {:?}", evil_c.flag(&symbol_short!("re_get")));
    assert_eq!(evil_c.flag(&symbol_short!("re_get")), Some(false), "get_escrow re-entered crew_gate");
    assert_eq!(evil_c.flag(&symbol_short!("ctl")), Some(true), "control: the hostile escrow can call other contracts");

    // A proof made for the vectors' period does not count in the attacker's period; so the attacker cannot even
    // complete its own period with the vectors. Force completion through storage to reach approve().
    let op = t.case("operator");
    assert_eq!(t.gate.try_submit(&own, &op.proof, &op.nullifier), Err(Ok(Error::InvalidProof)));
    e.as_contract(&t.gate.address, || {
        let mut p: Period = e.storage().persistent().get(&DataKey::Period(own.clone())).unwrap();
        p.count = 1;
        e.storage().persistent().set(&DataKey::Period(own.clone()), &p);
    });

    e.set_auths(&[]);
    let r = t.gate.try_approve(&own);
    std::println!("approve on the hostile escrow: {r:?}");
    std::println!(
        "flags: re_app {:?} stolen {:?}",
        evil_c.flag(&symbol_short!("re_app")),
        evil_c.flag(&symbol_short!("stolen"))
    );
    // Whatever the hostile escrow answered, the victim's milestone is untouched and its period is not approved.
    let m = MockEscrowClient::new(e, &victim).get_escrow().milestones.get(0).unwrap();
    assert_eq!(m.approvals.approval_count, 0, "the victim escrow was approved");
    let vp = t.gate.period(&victim_period);
    assert!(!vp.approved);
    assert_eq!(vp.count, 0);
    assert_ne!(evil_c.flag(&symbol_short!("re_app")), Some(true), "approve re-entered crew_gate");
    assert_ne!(evil_c.flag(&symbol_short!("stolen")), Some(true), "crew_gate authority was spent on the victim");
    // And the victim can still be approved the honest way only.
    assert_eq!(t.gate.try_approve(&victim_period), Err(Ok(Error::Incomplete)));
}

#[test]
fn r2_a_fake_escrow_opens_periods_without_limit_but_does_not_block_a_real_one() {
    let t = setup();
    t.env.mock_all_auths();
    let e = &t.env;
    let attacker = Address::generate(e);
    let before = persistent_entries(e, &t.gate.address);
    let mut ids = std::vec::Vec::new();
    for _ in 0..5 {
        let evil = e.register(EvilEscrow, ());
        let lie = escrow_value(e, vec![e, t.gate.address.clone()], vec![e, attacker.clone()]);
        // Not armed with a gate: get_escrow just lies.
        e.as_contract(&evil, || e.storage().instance().set(&symbol_short!("e"), &lie));
        ids.push(t.gate.open_period(&attacker, &attacker, &1, &15, &20261207, &1, &evil, &0).to_array());
    }
    ids.sort();
    ids.dedup();
    assert_eq!(ids.len(), 5, "distinct ids");
    let after = persistent_entries(e, &t.gate.address);
    std::println!("5 periods on fake escrows: persistent entries {before} -> {after}");
    assert_eq!(after - before, 5, "one entry per period");
    let (id, _) = t.open(3);
    assert_eq!(id, t.vector_period());
}

// ---------------------------------------------------------------------------------------------
// Round 2 — slots

#[test]
fn r2_huge_slot_count_never_completes() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(u32::MAX);
    let op = t.case("operator");
    assert_eq!(t.gate.submit(&id, &op.proof, &op.nullifier), 1);
    assert!(!t.gate.is_complete(&id));
    assert_eq!(t.gate.try_approve(&id), Err(Ok(Error::Incomplete)));
}

#[test]
fn r2_submit_after_approval_counts_on_but_never_approves_twice() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, escrow) = t.open(1);
    let op = t.case("operator");
    let mate = t.case("crewmate");
    t.gate.submit(&id, &op.proof, &op.nullifier);
    t.gate.approve(&id);
    assert_eq!(t.gate.submit(&id, &mate.proof, &mate.nullifier), 2);
    assert_eq!(t.gate.try_approve(&id), Err(Ok(Error::AlreadyApproved)));
    let p = t.gate.period(&id);
    assert!(p.approved && p.count == 2 && p.cupos == 1);
    let m = MockEscrowClient::new(&t.env, &escrow).get_escrow().milestones.get(0).unwrap();
    assert_eq!(m.approvals.approval_count, 1);
}

#[test]
fn r2_the_counter_does_not_wrap() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(2);
    let e = &t.env;
    e.as_contract(&t.gate.address, || {
        let mut p: Period = e.storage().persistent().get(&DataKey::Period(id.clone())).unwrap();
        p.count = u32::MAX;
        e.storage().persistent().set(&DataKey::Period(id.clone()), &p);
    });
    let op = t.case("operator");
    let r = t.gate.try_submit(&id, &op.proof, &op.nullifier);
    std::println!("submit at count = u32::MAX: {r:?}");
    assert!(r.is_err());
    assert_eq!(t.gate.period(&id).count, u32::MAX);
}

// ---------------------------------------------------------------------------------------------
// Round 2 — the proof

#[test]
fn r2_a_proof_with_the_nullifier_of_another_valid_proof_counts_zero_and_burns_nothing() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    let op = t.case("operator");
    let mate = t.case("crewmate");
    assert_eq!(t.gate.try_submit(&id, &op.proof, &mate.nullifier), Err(Ok(Error::InvalidProof)));
    assert_eq!(t.gate.try_submit(&id, &mate.proof, &op.nullifier), Err(Ok(Error::InvalidProof)));
    assert_eq!(t.gate.period(&id).count, 0);
    // The failed attempts did not burn either nullifier.
    assert_eq!(t.gate.submit(&id, &mate.proof, &mate.nullifier), 1);
    assert_eq!(t.gate.submit(&id, &op.proof, &op.nullifier), 2);
}

#[test]
fn r2_a_gate_proof_does_not_fill_a_slot() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    let g = t.case("operatorAtGate");
    assert_eq!(t.gate.try_submit(&id, &g.proof, &g.nullifier), Err(Ok(Error::InvalidProof)));
    assert_eq!(t.gate.period(&id).count, 0);
}

#[test]
fn r2_the_root_is_the_period_issuers_not_one_the_caller_brings() {
    let t = setup();
    t.env.mock_all_auths();
    // The attacker is an issuer too and publishes the very root the proofs were made on.
    let attacker = Address::generate(&t.env);
    t.gate.issue(&attacker, &t.root(), &t.receipt(0x50));
    let (id, _) = t.open(3); // period of t.issuer, who has no root yet
    let op = t.case("operator");
    assert_eq!(t.gate.try_submit(&id, &op.proof, &op.nullifier), Err(Ok(Error::NoRoot)));
    // The period's issuer publishes another root: still no.
    t.gate.issue(&t.issuer, &root_hex(&t.env, &t.v, "rootAfterRevoking0Hex"), &t.receipt(0x51));
    assert_eq!(t.gate.try_submit(&id, &op.proof, &op.nullifier), Err(Ok(Error::InvalidProof)));
    assert_eq!(t.gate.period(&id).count, 0);
    // The other direction: a period that names the attacker as issuer does count (its own escrow only).
}

#[test]
fn r2_degenerate_proof_points_never_pass() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    let op = t.case("operator");
    let e = &t.env;
    let zero1 = Bn254G1Affine::from_array(e, &[0u8; 64]);
    let zero2 = Bn254G2Affine::from_array(e, &[0u8; 128]);
    let variants = [
        Proof { a: zero1.clone(), b: op.proof.b.clone(), c: op.proof.c.clone() },
        Proof { a: op.proof.a.clone(), b: op.proof.b.clone(), c: zero1.clone() },
        Proof { a: zero1.clone(), b: zero2.clone(), c: zero1.clone() },
        Proof { a: op.proof.a.clone(), b: zero2.clone(), c: op.proof.c.clone() },
        Proof { a: -op.proof.a.clone(), b: op.proof.b.clone(), c: op.proof.c.clone() },
        Proof { a: op.proof.c.clone(), b: op.proof.b.clone(), c: op.proof.a.clone() },
        Proof { a: Bn254G1Affine::from_array(e, &[1u8; 64]), b: op.proof.b.clone(), c: op.proof.c.clone() },
        Proof { a: op.proof.a.clone(), b: Bn254G2Affine::from_array(e, &[1u8; 128]), c: op.proof.c.clone() },
    ];
    for (i, p) in variants.iter().enumerate() {
        let r = t.gate.try_submit(&id, p, &op.nullifier);
        std::println!("degenerate proof {i}: {r:?}");
        assert!(r.is_err(), "variant {i} counted");
        let g = t.gate.try_check(&t.issuer, &t.gate_name(), &1, &15, &20261207, p, &op.nullifier);
        assert!(!matches!(g, Ok(Ok(true))), "variant {i} opened the gate");
    }
    assert_eq!(t.gate.period(&id).count, 0);
    // A zero nullifier and an all-ones nullifier.
    for n in [[0u8; 32], [0xffu8; 32]] {
        let n = BytesN::from_array(e, &n);
        assert!(t.gate.try_submit(&id, &op.proof, &n).is_err());
    }
    assert_eq!(t.gate.submit(&id, &op.proof, &op.nullifier), 1);
}

// ---------------------------------------------------------------------------------------------
// Round 2 — revocation

#[test]
fn r2_revoke_accepts_any_index_and_any_root_even_the_same_one() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    // Same root: the bit says revoked and the proof of that leaf still counts.
    t.gate.revoke(&t.issuer, &0, &t.root());
    assert!(t.gate.is_revoked(&t.issuer, &0));
    let op = t.case("operator");
    assert_eq!(t.gate.submit(&id, &op.proof, &op.nullifier), 1);
    // An index far outside the 1024 leaves.
    t.gate.revoke(&t.issuer, &u32::MAX, &t.root());
    assert!(t.gate.is_revoked(&t.issuer, &u32::MAX));
    assert!(!t.gate.is_revoked(&t.issuer, &1024));
}

#[test]
fn r2_a_slot_counted_before_the_revocation_stays_counted() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, escrow) = t.open(1);
    let op = t.case("operator");
    assert_eq!(t.gate.submit(&id, &op.proof, &op.nullifier), 1);
    t.gate.revoke(&t.issuer, &0, &root_hex(&t.env, &t.v, "rootAfterRevoking0Hex"));
    assert_eq!(t.gate.period(&id).count, 1);
    t.gate.approve(&id);
    let m = MockEscrowClient::new(&t.env, &escrow).get_escrow().milestones.get(0).unwrap();
    assert_eq!(m.approvals.approval_count, 1);
}

#[test]
fn r2_reissuing_the_old_root_revives_old_proofs() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let (id, _) = t.open(3);
    t.gate.revoke(&t.issuer, &0, &root_hex(&t.env, &t.v, "rootAfterRevoking0Hex"));
    let op = t.case("operator");
    assert_eq!(t.gate.try_submit(&id, &op.proof, &op.nullifier), Err(Ok(Error::InvalidProof)));
    // The issuer publishes the first root again (issue has no memory of revocations).
    t.gate.issue(&t.issuer, &t.root(), &t.receipt(0x52));
    assert!(t.gate.is_revoked(&t.issuer, &0));
    assert_eq!(t.gate.submit(&id, &op.proof, &op.nullifier), 1);
}

// ---------------------------------------------------------------------------------------------
// Round 2 — the key

#[test]
fn r2_the_constructor_cannot_be_called_again() {
    for wasm in [false, true] {
        let env = Env::default();
        env.cost_estimate().budget().reset_unlimited();
        env.mock_all_auths();
        let v = vectors();
        let anchor = anchor_wasm::register(&env);
        let id = Address::from_str(&env, str_of(&v, &["crewGate"]));
        if wasm {
            env.register_at(&id, anchor_wasm::built("crew_gate").as_slice(), (vk_from(&env, &v), anchor.clone()));
        } else {
            env.register_at(&id, CrewGate, (vk_from(&env, &v), anchor.clone()));
        }
        let gate = CrewGateClient::new(&env, &id);
        // A key that differs from the deployed one: alpha replaced by ic[0].
        let mut other = vk_from(&env, &v);
        other.alpha = other.ic.get(0).unwrap();
        let args: Vec<Val> = vec![&env, other.into_val(&env), anchor.into_val(&env)];
        for name in ["__constructor", "constructor", "initialize", "init", "set_vk"] {
            let r = env.try_invoke_contract::<Val, soroban_sdk::Error>(&id, &Symbol::new(&env, name), args.clone());
            std::println!("wasm={wasm}: calling {name} on the deployed contract: {r:?}");
            assert!(r.is_err(), "{name} was callable");
        }
        // Control: the same route reaches a function that exists.
        let ok = env.try_invoke_contract::<BytesN<32>, soroban_sdk::Error>(&id, &Symbol::new(&env, "period_context"), vec![&env, BytesN::from_array(&env, &[1u8; 32]).into_val(&env)]);
        assert!(ok.is_ok(), "control");
        // The original key is still the one in use: the vector proof counts.
        let issuer = Address::generate(&env);
        let owner = Address::generate(&env);
        gate.issue(&issuer, &root_hex(&env, &v, "rootHex"), &BytesN::from_array(&env, &[7u8; 32]));
        let escrow = escrow_at(&env, &Address::from_str(&env, str_of(&v, &["escrow"])), vec![&env, id.clone()], vec![&env, owner.clone()]);
        let pid = gate.open_period(&owner, &issuer, &1, &15, &20261207, &1, &escrow, &0);
        let op = case(&env, &v, "operator");
        assert_eq!(gate.submit(&pid, &op.proof, &op.nullifier), 1);
    }
}

#[test]
fn r2_key_shapes_the_constructor_refuses_and_accepts() {
    let v = vectors();
    let try_deploy = |f: &dyn Fn(&Env, &mut VerificationKey)| {
        let env = Env::default();
        env.cost_estimate().budget().reset_unlimited();
        let mut vk = vk_from(&env, &v);
        f(&env, &mut vk);
        let anchor = anchor_wasm::register(&env);
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| env.register(CrewGate, (vk, anchor)))).is_ok()
    };
    assert!(try_deploy(&|_, _| {}), "the good key deploys");
    assert!(!try_deploy(&|_, vk| vk.ic.pop_back().map(|_| ()).unwrap()), "6 ic points");
    assert!(!try_deploy(&|_, vk| vk.ic.push_back(vk.ic.get(0).unwrap())), "8 ic points");
    assert!(!try_deploy(&|e, vk| vk.ic = Vec::new(e)), "0 ic points");
    // Seven points that are not on the curve: accepted. The constructor checks the count only.
    let off_curve = try_deploy(&|e, vk| vk.ic.set(1, Bn254G1Affine::from_array(e, &[1u8; 64])));
    std::println!("a key with an off-curve ic point deploys: {off_curve}");
    let bad_g2 = try_deploy(&|e, vk| vk.delta = Bn254G2Affine::from_array(e, &[1u8; 128]));
    std::println!("a key with an off-curve delta deploys: {bad_g2}");
}

#[test]
fn r2_a_key_with_an_off_curve_point_makes_every_verification_fail_closed() {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    env.mock_all_auths();
    let v = vectors();
    let mut vk = vk_from(&env, &v);
    vk.ic.set(6, Bn254G1Affine::from_array(&env, &[1u8; 64]));
    let anchor = anchor_wasm::register(&env);
    let gate_id = Address::from_str(&env, str_of(&v, &["crewGate"]));
    if std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| env.register_at(&gate_id, CrewGate, (vk, anchor)))).is_err() {
        std::println!("off-curve key refused at deployment");
        return;
    }
    let gate = CrewGateClient::new(&env, &gate_id);
    let issuer = Address::generate(&env);
    let owner = Address::generate(&env);
    gate.issue(&issuer, &root_hex(&env, &v, "rootHex"), &BytesN::from_array(&env, &[7u8; 32]));
    let escrow = escrow_at(&env, &Address::from_str(&env, str_of(&v, &["escrow"])), vec![&env, gate_id.clone()], vec![&env, owner.clone()]);
    let id = gate.open_period(&owner, &issuer, &1, &15, &20261207, &1, &escrow, &0);
    let op = case(&env, &v, "operator");
    let r = gate.try_submit(&id, &op.proof, &op.nullifier);
    std::println!("submit under an off-curve key: {r:?}");
    assert!(r.is_err());
    assert_eq!(gate.period(&id).count, 0);
}

// ---------------------------------------------------------------------------------------------
// Round 2 — storage

#[test]
fn r2_storage_written_by_each_function() {
    let t = setup();
    t.env.mock_all_auths();
    let e = &t.env;
    let g = &t.gate.address;
    let a = &t.anchor.address;
    let n = |label: &str, before: (usize, usize)| {
        let now = (persistent_entries(e, g), persistent_entries(e, a));
        std::println!("{label}: crew_gate +{}, receipt_anchor +{}", now.0 - before.0, now.1 - before.1);
        (now.0 - before.0, now.1 - before.1)
    };
    let snap = || (persistent_entries(e, g), persistent_entries(e, a));

    let s = snap();
    t.anchor.anchor(&t.owner, &t.receipt(0x60));
    assert_eq!(n("anchor", s), (0, 1));
    let s = snap();
    t.gate.issue(&t.issuer, &t.root(), &t.receipt(0x61));
    assert_eq!(n("issue (first)", s), (1, 1));
    let s = snap();
    t.gate.issue(&t.issuer, &t.root(), &t.receipt(0x62));
    assert_eq!(n("issue (again)", s), (0, 1));
    let s = snap();
    let (id, _) = t.open(2);
    assert_eq!(n("open_period", s), (1, 0));
    let s = snap();
    let op = t.case("operator");
    let mate = t.case("crewmate");
    t.gate.submit(&id, &op.proof, &op.nullifier);
    assert_eq!(n("submit", s), (1, 0));
    let s = snap();
    assert!(t.gate.try_submit(&id, &op.proof, &op.nullifier).is_err());
    assert!(t.gate.try_submit(&id, &op.proof, &mate.nullifier).is_err());
    assert_eq!(n("submit refused (repeated, invalid)", s), (0, 0));
    t.gate.submit(&id, &mate.proof, &mate.nullifier);
    let s = snap();
    t.gate.approve(&id);
    assert_eq!(n("approve", s), (0, 0));
    let s = snap();
    t.gate.revoke(&t.issuer, &0, &root_hex(e, &t.v, "rootAfterRevoking0Hex"));
    assert_eq!(n("revoke (new index)", s), (1, 0));
    let s = snap();
    t.gate.revoke(&t.issuer, &0, &root_hex(e, &t.v, "rootAfterRevoking0Hex"));
    assert_eq!(n("revoke (same index)", s), (0, 0));

    // check and the readers write nothing at all, in any contract.
    t.gate.issue(&t.issuer, &t.root(), &t.receipt(0x63));
    let gp = t.case("operatorAtGate");
    let all = all_entries(e);
    let ttl_before = e.as_contract(g, || e.storage().instance().get_ttl());
    assert!(t.gate.check(&t.issuer, &t.gate_name(), &1, &15, &20261207, &gp.proof, &gp.nullifier));
    assert!(!t.gate.check(&t.issuer, &t.gate_name(), &1, &15, &20261208, &gp.proof, &gp.nullifier));
    let _ = t.gate.is_complete(&id);
    let _ = t.gate.period(&id);
    let _ = t.gate.current_root(&t.issuer);
    let _ = t.gate.is_revoked(&t.issuer, &0);
    let _ = t.gate.period_context(&id);
    assert_eq!(all_entries(e), all, "a reader wrote an entry");
    assert_eq!(e.as_contract(g, || e.storage().instance().get_ttl()), ttl_before);
    assert!(e.events().all().events().is_empty(), "crew_gate readers emitted an event");
}

#[test]
fn r2_crew_gate_emits_no_event_of_its_own() {
    let t = setup();
    t.env.mock_all_auths();
    t.gate.issue(&t.issuer, &t.root(), &t.receipt(0x70));
    let ev = t.env.events().all();
    std::println!("events after issue: {}", ev.events().len());
    assert_eq!(ev.events().len(), 1);
    assert_eq!(ev.filter_by_contract(&t.anchor.address).events().len(), 1);
    assert_eq!(ev.filter_by_contract(&t.gate.address).events().len(), 0);
    let (id, _) = t.open(1);
    assert!(t.env.events().all().events().is_empty());
    let op = t.case("operator");
    t.gate.submit(&id, &op.proof, &op.nullifier);
    assert!(t.env.events().all().events().is_empty());
    t.gate.revoke(&t.issuer, &1, &t.root());
    assert!(t.env.events().all().events().is_empty());
}

#[test]
fn r2_entries_are_not_extended_by_reads_and_die_after_the_ttl() {
    let t = setup();
    t.env.mock_all_auths();
    t.issue_vector_root();
    let e = &t.env;
    let g = &t.gate.address;
    let key = DataKey::Root(t.issuer.clone());
    let ttl0 = e.as_contract(g, || e.storage().persistent().get_ttl(&key));
    e.ledger().with_mut(|l| l.sequence_number += 600_000);
    let _ = t.gate.current_root(&t.issuer);
    let ttl1 = e.as_contract(g, || e.storage().persistent().get_ttl(&key));
    std::println!("root entry ttl: {ttl0} at write, {ttl1} after 600,000 ledgers and a read");
    assert_eq!(ttl0 - ttl1, 600_000);
    // Another issuer's write bumps the instance but not this issuer's root.
    t.gate.issue(&Address::generate(e), &t.root(), &t.receipt(0x71));
    assert_eq!(e.as_contract(g, || e.storage().persistent().get_ttl(&key)), ttl1);
    assert!(e.as_contract(g, || e.storage().instance().get_ttl()) >= TTL);
}

// ---------------------------------------------------------------------------------------------
// Round 2 — contexts

#[test]
fn r2_contexts_are_field_elements_and_do_not_collide_across_domains() {
    let t = setup();
    let e = &t.env;
    for id in [[0u8; 32], [1u8; 32], [0xffu8; 32]] {
        let c = t.gate.period_context(&BytesN::from_array(e, &id));
        assert_eq!(c.to_array()[0], 0);
        assert!(verifier::is_canonical(&c));
    }
    // "gate" || "ramp-1" || date  vs  a gate id that swallows a byte of the date.
    let a = t.gate.gate_context(&String::from_str(e, "ramp-1"), &20261207);
    let b = t.gate.gate_context(&String::from_str(e, "ramp-"), &20261207);
    let c = t.gate.gate_context(&String::from_str(e, ""), &20261207);
    assert!(a != b && b != c && a != c);
    // An empty gate id and a gate id shaped like the period layout do not reproduce a period context.
    let mut shaped = std::vec::Vec::new();
    shaped.extend_from_slice(b"XX");
    let s = String::from_str(e, "XX");
    assert_ne!(t.gate.gate_context(&s, &1), t.gate.period_context(&BytesN::from_array(e, &[1u8; 32])));
    let _ = shaped;
}
