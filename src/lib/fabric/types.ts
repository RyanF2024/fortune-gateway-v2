// Provider-neutral V3 contracts. Shared by the evaluator, shadow observer and UI.
import type { CapabilityKey } from "./capabilities";

export type EvidenceLevel = "ADVERTISED" | "VERIFIED" | "OBSERVED" | "EFFECTIVE";
export type CapabilityEvidence = { capability: CapabilityKey; level: EvidenceLevel; source: string };
export type CapabilityRequirement = { capability: CapabilityKey; required: boolean };
export type ContextRequirements = { estimatedInputTokens?: number | undefined };
export type PolicyConstraints = {
  privacyClass?: string; residencyRegion?: string; sovereigntyClass?: string;
  maxLatencyMs?: number; maxCostPer1MInputUsd?: number;
};

export type ReadinessStatus = "UNKNOWN" | "READY" | "DEGRADED" | "UNAVAILABLE" | "DISABLED";

/** A target with everything the evaluator needs, resolved server-side within one organisation. */
export type CandidateTarget = {
  id: string; slug: string; kind: "MANAGED" | "NODE"; status: "ACTIVE" | "DISABLED";
  modelId: string; modelActive: boolean; runtimeId: string | null; computeNodeId: string | null;
  providerConnected: boolean | null;          // MANAGED: provider configured; null = unknown
  nodeStatus: string | null;                   // NODE: compute_nodes.status
  runtimeOnNode: boolean | null; modelOnRuntime: boolean | null;
  evidence: CapabilityEvidence[];
  contextWindow: { advertised?: number | null; verified?: number | null; effective?: number | null; maxSafe?: number | null };
  privacyClasses: string[]; residencyRegions: string[]; sovereigntyClass: string | null;
  estimatedLatencyMs: number | null; inputCostPer1M: number | null;
};

export type ExclusionReason =
  | "TARGET_DISABLED" | "MODEL_INACTIVE" | "PROVIDER_NOT_CONNECTED" | "NODE_NOT_ONLINE"
  | "RUNTIME_NOT_ON_NODE" | "MODEL_NOT_ON_RUNTIME" | "CAPABILITY_MISSING" | "CONTEXT_TOO_LARGE"
  | "PRIVACY_INCOMPATIBLE" | "RESIDENCY_INCOMPATIBLE" | "SOVEREIGNTY_INCOMPATIBLE"
  | "LATENCY_EXCEEDED" | "COST_EXCEEDED";

export type CheckResult = "PASS" | "FAIL" | "NO_EVIDENCE" | "NOT_REQUIRED";

export type CandidateEvaluation = {
  targetId: string; slug: string; eligible: boolean; readiness: ReadinessStatus;
  exclusions: ExclusionReason[];
  checks: Record<"availability" | "capability" | "context" | "privacy" | "residency" | "sovereignty" | "latency" | "cost", CheckResult>;
  missingCapabilities: CapabilityKey[]; unverifiedCapabilities: CapabilityKey[];
  rank: number | null; rankKey: (number | string)[] | null;
};

export type StrategyDecision = {
  strategyVersion: string; mode: "SHADOW"; dispatchable: false;
  status: "EVALUATED" | "NO_ELIGIBLE_TARGET" | "NO_TARGETS";
  requirements: CapabilityRequirement[]; unknownCapabilities: string[];
  candidates: CandidateEvaluation[];
  selectedTargetId: string | null; fallbackTargetIds: string[]; reason: string;
};
