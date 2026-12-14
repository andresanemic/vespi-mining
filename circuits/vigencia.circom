pragma circom 2.2.3;

include "circomlib/circuits/bitify.circom";
include "circomlib/circuits/mux2.circom";
include "circomlib/circuits/poseidon.circom";

// Root of a Poseidon Merkle tree. pathBits[i] is 1 when the node at level i is a right child,
// that is, bit i of the leaf index counted from the least significant.
template MerkleRoot(levels) {
    signal input leaf;
    signal input siblings[levels];
    signal input pathBits[levels];
    signal output root;

    signal nodes[levels + 1];
    signal left[levels];
    signal right[levels];
    component hashers[levels];

    nodes[0] <== leaf;
    for (var i = 0; i < levels; i++) {
        pathBits[i] * (1 - pathBits[i]) === 0;
        left[i] <== nodes[i] + pathBits[i] * (siblings[i] - nodes[i]);
        right[i] <== siblings[i] + nodes[i] - left[i];
        hashers[i] = Poseidon(2);
        hashers[i].inputs[0] <== left[i];
        hashers[i].inputs[1] <== right[i];
        nodes[i + 1] <== hashers[i].out;
    }
    root <== nodes[levels];
}

// a <= b for n-bit values. Same arithmetic as circomlib's LessEqThan(n) (LessThan(n) on a and b + 1),
// restated so the low bits are marked as intentionally unused and `circom --inspect` stays silent.
// Only sound when both inputs are range-checked to n bits.
template LessEqBits(n) {
    assert(n <= 252);
    signal input in[2];
    signal output out;

    signal bits[n + 1] <== Num2Bits(n + 1)(in[0] + (1 << n) - (in[1] + 1));
    for (var i = 0; i < n; i++) {
        _ <== bits[i];
    }
    out <== 1 - bits[n];
}

// Proves, without revealing the credential, that:
//   - its leaf is in the tree whose root is public;
//   - it is for the requested equipment;
//   - its program is accepted by the mask (bit `programa` of `mascara`, least significant first);
//   - vigenteDesde <= fechaControl <= vigenteHasta (dates as YYYYMMDD integers);
//   - nullifier = Poseidon(secreto, contexto).
// leaf = Poseidon(commitment, equipo, programa, vigenteDesde, vigenteHasta, hashRecibo, sal),
// commitment = Poseidon(secreto), so the issuer can compute the leaf without knowing the secret.
// Lines tagged `@check` are the final assertions; the tamper tests remove them to build a
// dishonest prover and expect the strict constraints to reject its witness.
template Vigencia(levels) {
    // Public, in this order.
    signal input root;
    signal input equipo;
    signal input mascara;
    signal input fechaControl;
    signal input contexto;
    signal input nullifier;

    // Private.
    signal input secreto;
    signal input programa;
    signal input vigenteDesde;
    signal input vigenteHasta;
    signal input hashRecibo;
    signal input sal;
    signal input siblings[levels];
    signal input pathBits[levels];

    // Ranges: programa has 2 bits, mascara 4, every date 32. LessEqBits(32) is only sound on 32-bit values.
    signal programaBits[2] <== Num2Bits(2)(programa);
    signal mascaraBits[4] <== Num2Bits(4)(mascara);
    _ <== Num2Bits(32)(fechaControl);
    _ <== Num2Bits(32)(vigenteDesde);
    _ <== Num2Bits(32)(vigenteHasta);

    // The credential's program is accepted by the mask.
    signal accepted <== Mux2()(mascaraBits, programaBits);
    accepted === 1; // @check

    // The control date falls inside the validity window.
    signal notBefore <== LessEqBits(32)([vigenteDesde, fechaControl]);
    notBefore === 1; // @check
    signal notAfter <== LessEqBits(32)([fechaControl, vigenteHasta]);
    notAfter === 1; // @check

    // The leaf is in the published tree.
    signal commitment <== Poseidon(1)([secreto]);
    signal leaf <== Poseidon(7)([commitment, equipo, programa, vigenteDesde, vigenteHasta, hashRecibo, sal]);
    signal computedRoot <== MerkleRoot(levels)(leaf, siblings, pathBits);
    computedRoot === root; // @check

    // The nullifier comes from the secret and the context.
    signal computedNullifier <== Poseidon(2)([secreto, contexto]);
    computedNullifier === nullifier; // @check
}

component main {public [root, equipo, mascara, fechaControl, contexto, nullifier]} = Vigencia(10);
