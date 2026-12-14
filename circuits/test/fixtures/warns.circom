pragma circom 2.2.3;

// Control for the --inspect test: circomlib's LessEqThan(32) leaves an unused-output warning (CA02).
include "circomlib/circuits/comparators.circom";

component main = LessEqThan(32);
