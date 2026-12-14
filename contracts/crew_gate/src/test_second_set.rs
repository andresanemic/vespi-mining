// A second proof set (crew_gate/testdata/second-set.json, from circuits/scripts/second-set.mjs):
// another crew_gate address, gate, dates, tree and secrets, with periods on four fixed escrows.
// First written by the independent review of C2 (its round 3); adapted to derived period ids.

use super::*;

fn rev() -> serde_json::Value {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("testdata/second-set.json");
    serde_json::from_str(&std::fs::read_to_string(path).expect("testdata/second-set.json: run circuits/scripts/second-set.mjs")).unwrap()
}

struct R3 {
    env: Env,
    r: serde_json::Value,
    gate: CrewGateClient<'static>,
    issuer: Address,
    owner: Address,
    /// Periods p1 to p4: milestone 1 of four fixed escrows; p3 is the set's (equipo 3, mask 5, 3 slots).
    p1: BytesN<32>,
    p2: BytesN<32>,
    p3: BytesN<32>,
    p4: BytesN<32>,
}

struct C3 {
    proof: Proof,
    nullifier: BytesN<32>,
    public: StdVec<StdString>,
}

impl R3 {
    fn new() -> R3 {
        R3::with(false)
    }
    /// With `wasm`, crew_gate itself runs from its built wasm instead of natively.
    fn with(wasm: bool) -> R3 {
        let env = Env::default();
        env.cost_estimate().budget().reset_unlimited();
        env.ledger().with_mut(|l| {
            l.sequence_number = 5_000;
            l.max_entry_ttl = 3_110_400;
        });
        env.mock_all_auths();
        let v = vectors();
        let r = rev();
        let anchor = anchor_wasm::register(&env);
        let id = Address::from_str(&env, r["crewGate"].as_str().unwrap());
        assert_ne!(r["crewGate"], v["crewGate"]);
        // The key comes from the shared vectors: it is the deployed one.
        if wasm {
            env.register_at(&id, anchor_wasm::built("crew_gate").as_slice(), (vk_from(&env, &v), anchor));
        } else {
            env.register_at(&id, CrewGate, (vk_from(&env, &v), anchor));
        }
        let pid = |k: &str| BytesN::from_array(&env, &arr::<32>(str_of(&r, &["periodIdsHex", k])));
        let (p1, p2, p3, p4) = (pid("p1"), pid("p2"), pid("p3"), pid("p4"));
        R3 { gate: CrewGateClient::new(&env, &id), issuer: Address::generate(&env), owner: Address::generate(&env), env, r, p1, p2, p3, p4 }
    }
    fn hex32(&self, path: &[&str]) -> BytesN<32> {
        BytesN::from_array(&self.env, &arr::<32>(str_of(&self.r, path)))
    }
    fn case(&self, name: &str) -> C3 {
        let c = self.r["cases"].as_array().unwrap().iter().find(|c| c["name"] == name).unwrap();
        let s = &c["soroban"];
        C3 {
            proof: Proof {
                a: Bn254G1Affine::from_array(&self.env, &arr::<64>(s["a"].as_str().unwrap())),
                b: Bn254G2Affine::from_array(&self.env, &arr::<128>(s["b"].as_str().unwrap())),
                c: Bn254G1Affine::from_array(&self.env, &arr::<64>(s["c"].as_str().unwrap())),
            },
            nullifier: BytesN::from_array(&self.env, &arr::<32>(c["nullifierHex"].as_str().unwrap())),
            public: c["publicSignals"].as_array().unwrap().iter().map(|x| x.as_str().unwrap().into()).collect(),
        }
    }
    /// Opens p1 and p2 (same terms as p3), p3 (equipo 3, mask 5, 20270110, 3 slots) and p4 (equipo 1,
    /// mask 3), each on milestone 1 of its fixed escrow; the ids are the ones the script derived.
    fn open_all(&self) -> Address {
        let o = |k: &str, equipo: u32, mascara: u32, cupos: u32| {
            let e = &self.env;
            let at = Address::from_str(e, str_of(&self.r, &["escrows", k]));
            let esc = escrow_at(e, &at, vec![e, self.gate.address.clone()], vec![e, self.owner.clone()]);
            (self.gate.open_period(&self.owner, &self.issuer, &equipo, &mascara, &20270110, &cupos, &esc, &1), esc)
        };
        assert_eq!(o("p1", 3, 5, 3).0, self.p1);
        assert_eq!(o("p2", 3, 5, 3).0, self.p2);
        let (id, esc) = o("p3", 3, 5, 3);
        assert_eq!(id, self.p3);
        assert_eq!(o("p4", 1, 3, 1).0, self.p4);
        esc
    }
    fn issue(&self) {
        self.gate.issue(&self.issuer, &self.hex32(&["rootHex"]), &BytesN::from_array(&self.env, &[0xa1; 32]));
    }
}

#[test]
fn r3_contexts_of_the_new_set_match_the_script() {
    let t = R3::new();
    assert_eq!(t.gate.period_context(&t.p3), t.hex32(&["contextsHex", "period3"]));
    assert_eq!(t.gate.period_context(&t.p2), t.hex32(&["contextsHex", "period2"]));
    assert_eq!(t.gate.period_context(&t.p4), t.hex32(&["contextsHex", "period4"]));
    let gate = String::from_str(&t.env, t.r["gate"].as_str().unwrap());
    assert_eq!(t.gate.gate_context(&gate, &20270110), t.hex32(&["contextsHex", "gate"]));
    assert_eq!(t.r["refusedByProver"], "3");
}

#[test]
fn r3_every_new_proof_is_valid_under_its_own_public_inputs() {
    let t = R3::new();
    let vk = vk_from(&t.env, &vectors());
    for c in t.r["cases"].as_array().unwrap() {
        let name = c["name"].as_str().unwrap();
        let k = t.case(name);
        let mut inputs = Vec::new(&t.env);
        for p in &k.public {
            inputs.push_back(fr_dec(&t.env, p));
        }
        assert!(verifier::verify(&t.env, &vk, &k.proof, &inputs), "{name}");
    }
}

#[test]
fn r3_the_new_crew_fills_period_3_and_the_milestone_is_approved() {
    fills(R3::new());
}

#[test]
fn r3_the_same_on_the_built_crew_gate_wasm() {
    let t = R3::with(true);
    t.env.cost_estimate().budget().reset_unlimited();
    fills(t);
}

fn fills(t: R3) {
    t.issue();
    let escrow = t.open_all();
    let (a, b, c) = (t.case("a"), t.case("b"), t.case("c_last_day"));

    // What must not count in period 3.
    let no = |name: &str| {
        let k = t.case(name);
        assert_eq!(t.gate.try_submit(&t.p3, &k.proof, &k.nullifier), Err(Ok(Error::InvalidProof)), "{name}");
    };
    no("a_period2"); // the same person, proof made for period 2
    no("a_gate"); // made for the gate
    no("d_mask15"); // program outside the period's mask
    no("e_equipo2"); // another equipment
    no("swapped"); // made for period 4
    no("a_after_revoking_1"); // on a root that is not the current one
    assert_eq!(t.gate.try_submit(&t.p3, &a.proof, &b.nullifier), Err(Ok(Error::InvalidProof)));
    assert_eq!(t.gate.period(&t.p3).count, 0);

    assert_eq!(t.gate.submit(&t.p3, &a.proof, &a.nullifier), 1);
    assert_eq!(t.gate.try_submit(&t.p3, &a.proof, &a.nullifier), Err(Ok(Error::NullifierUsed)));
    assert_eq!(t.gate.try_submit(&t.p3, &a.proof, &plus_r(&a.nullifier)), Err(Ok(Error::NullifierOutOfRange)));
    assert_eq!(t.gate.submit(&t.p3, &b.proof, &b.nullifier), 2);
    assert!(!t.gate.is_complete(&t.p3));
    assert_eq!(t.gate.try_approve(&t.p3), Err(Ok(Error::Incomplete)));
    assert_eq!(t.gate.submit(&t.p3, &c.proof, &c.nullifier), 3);
    assert!(t.gate.is_complete(&t.p3));

    // Period 2 takes the proof made for it and not the ones made for 3.
    let a2 = t.case("a_period2");
    assert_eq!(t.gate.try_submit(&t.p2, &a.proof, &a.nullifier), Err(Ok(Error::InvalidProof)));
    assert_eq!(t.gate.submit(&t.p2, &a2.proof, &a2.nullifier), 1);
    assert_ne!(a2.nullifier, a.nullifier);

    t.env.set_auths(&[]);
    t.gate.approve(&t.p3);
    let e = MockEscrowClient::new(&t.env, &escrow).get_escrow();
    assert_eq!(e.milestones.get(1).unwrap().approvals.approved_by, vec![&t.env, t.gate.address.clone()]);
    assert_eq!(e.milestones.get(0).unwrap().approvals.approval_count, 0);
    assert_eq!(t.gate.try_approve(&t.p2), Err(Ok(Error::Incomplete)));
    assert_eq!(t.gate.try_approve(&t.p1), Err(Ok(Error::Incomplete)));
}

#[test]
fn r3_public_inputs_in_another_order_do_not_count() {
    let t = R3::new();
    t.issue();
    t.open_all();
    // "swapped" is a valid proof for (root, equipo 3, mask 1, date, context of period 4, nullifier).
    // Period 4 asks for equipo 1, mask 3: it would pass only if the contract swapped the two inputs.
    let s = t.case("swapped");
    assert_eq!(s.public[1], "3");
    assert_eq!(s.public[2], "1");
    let p = t.gate.period(&t.p4);
    assert_eq!((p.equipo, p.mascara), (1, 3));
    assert_eq!(t.gate.try_submit(&t.p4, &s.proof, &s.nullifier), Err(Ok(Error::InvalidProof)));
    assert_eq!(t.gate.period(&t.p4).count, 0);
}

#[test]
fn r3_revocation_in_the_new_set() {
    let t = R3::new();
    t.issue();
    t.open_all();
    let a = t.case("a");
    assert_eq!(t.gate.submit(&t.p3, &a.proof, &a.nullifier), 1);
    t.gate.revoke(&t.issuer, &1, &t.hex32(&["rootAfterRevoking1Hex"]));
    assert!(t.gate.is_revoked(&t.issuer, &1));
    assert_eq!(t.gate.current_root(&t.issuer), Some(t.hex32(&["rootAfterRevoking1Hex"])));
    // The revoked person's proof (made before) and a non-revoked person's old-root proof: both out.
    let b = t.case("b");
    let c_old = t.case("c_last_day");
    assert_eq!(t.gate.try_submit(&t.p3, &b.proof, &b.nullifier), Err(Ok(Error::InvalidProof)));
    assert_eq!(t.gate.try_submit(&t.p3, &c_old.proof, &c_old.nullifier), Err(Ok(Error::InvalidProof)));
    // On the new root the others pass; the one who already counted cannot count again with a new proof.
    let c_new = t.case("c_after_revoking_1");
    assert_eq!(c_new.nullifier, c_old.nullifier);
    assert_eq!(t.gate.submit(&t.p3, &c_new.proof, &c_new.nullifier), 2);
    let a_new = t.case("a_after_revoking_1");
    assert_eq!(a_new.nullifier, a.nullifier);
    assert_eq!(t.gate.try_submit(&t.p3, &a_new.proof, &a_new.nullifier), Err(Ok(Error::NullifierUsed)));
    assert_eq!(t.gate.period(&t.p3).count, 2);
}

#[test]
fn r3_the_gate_with_the_new_set() {
    let t = R3::new();
    t.issue();
    let g = t.case("a_gate");
    let gate = String::from_str(&t.env, "porteria-7");
    let chk = |issuer: &Address, gate: &String, equipo: u32, mascara: u32, fecha: u32, k: &C3| {
        t.gate.check(issuer, gate, &equipo, &mascara, &fecha, &k.proof, &k.nullifier)
    };
    assert!(chk(&t.issuer, &gate, 3, 5, 20270110, &g));
    assert!(chk(&t.issuer, &gate, 3, 5, 20270110, &g), "shown twice");
    assert!(!chk(&t.issuer, &String::from_str(&t.env, "porteria-8"), 3, 5, 20270110, &g));
    assert!(!chk(&t.issuer, &String::from_str(&t.env, "ramp-1"), 3, 5, 20270110, &g));
    assert!(!chk(&t.issuer, &gate, 3, 5, 20270111, &g));
    assert!(!chk(&t.issuer, &gate, 3, 15, 20270110, &g));
    assert!(!chk(&t.issuer, &gate, 5, 3, 20270110, &g));
    assert!(!chk(&t.issuer, &gate, 1, 5, 20270110, &g));
    assert!(!chk(&Address::generate(&t.env), &gate, 3, 5, 20270110, &g));
    assert!(!chk(&t.issuer, &gate, 3, 5, 20270110, &t.case("a")), "a payment proof at the gate");
    // Another issuer that publishes the same root: the gate that trusts it says yes. The gate's issuer is configuration.
    let other = Address::generate(&t.env);
    t.gate.issue(&other, &t.hex32(&["rootHex"]), &BytesN::from_array(&t.env, &[0xa2; 32]));
    assert!(chk(&other, &gate, 3, 5, 20270110, &g));
    // Revoking leaf 0 closes the gate for it.
    t.gate.revoke(&t.issuer, &0, &t.hex32(&["rootAfterRevoking1Hex"]));
    assert!(!chk(&t.issuer, &gate, 3, 5, 20270110, &g));
}
