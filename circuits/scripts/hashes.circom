pragma circom 2.2.3;

include "circomlib/circuits/poseidon.circom";

// Helper for scripts and tests: the same Poseidon instances the validity circuit uses.
template Hashes() {
    signal input a[7];
    signal output h1;
    signal output h2;
    signal output h7;

    h1 <== Poseidon(1)([a[0]]);
    h2 <== Poseidon(2)([a[0], a[1]]);
    h7 <== Poseidon(7)(a);
}

component main = Hashes();
