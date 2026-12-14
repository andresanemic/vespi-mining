//! The part of the Trustless Work v2 multi-release escrow interface that crew_gate calls:
//! `get_escrow` and `approve_milestones`. Types copied field for field from the v2 contract spec.

use soroban_sdk::{contractclient, contracttype, Address, Env, String, Vec};

#[contracttype]
#[derive(Debug, Clone, Eq, PartialEq)]
pub struct Roles {
    pub admin: Address,
    pub approvers: Vec<Address>,
    pub dispute_resolvers: Vec<Address>,
    pub observers: Vec<Address>,
    pub platform: Address,
    pub release_signers: Vec<Address>,
    pub service_providers: Vec<Address>,
}

#[contracttype]
#[derive(Debug, Clone, Eq, PartialEq)]
pub struct Escrow {
    pub description: String,
    pub engagement_id: String,
    pub milestones: Vec<Milestone>,
    pub platform_fee: u32,
    pub receiver_memo: u32,
    pub roles: Roles,
    pub title: String,
    pub trustline: Trustline,
}

#[contracttype]
#[derive(Debug, Clone, Eq, PartialEq)]
pub struct Dispute {
    pub is_disputed: bool,
    pub reason: String,
    pub resolved: bool,
}

#[contracttype]
#[derive(Debug, Clone, Eq, PartialEq)]
pub struct Milestone {
    pub amount: i128,
    pub approvals: MilestoneApprovals,
    pub description: String,
    pub dispute: Dispute,
    pub evidence: String,
    pub receiver: Address,
    pub released: bool,
    pub status: String,
}

#[contracttype]
#[derive(Debug, Clone, Eq, PartialEq)]
pub struct MilestoneApprovals {
    pub approval_count: u32,
    pub approved_by: Vec<Address>,
    pub target: u32,
}

#[contracttype]
#[derive(Debug, Clone, Eq, PartialEq)]
pub struct Trustline {
    pub address: Address,
}

/// `get_escrow` returns `Result<Escrow, EscrowError>` and `approve_milestones` returns
/// `Result<(), MilestoneError>` in the real contract; an error makes the cross-contract call fail.
#[contractclient(name = "EscrowClient")]
pub trait EscrowApi {
    fn get_escrow(env: Env) -> Escrow;
    fn approve_milestones(env: Env, milestone_indices: Vec<u32>, approver: Address);
}

