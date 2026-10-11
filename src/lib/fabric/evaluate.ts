// Pure, deterministic shadow evaluator. No I/O, no models, no dispatch.
// Order: hard constraints (availability, capability, context, privacy, residency, sovereignty,
// latency, cost) exclude first; only fully eligible targets are ranked. Ranking never compensates
// for a hard failure, and missing evidence is reported as NO_EVIDENCE rather than scored.
import { normalizeCapabilities } from "./capabilities";
import type { CandidateEvaluation, CandidateTarget, CapabilityRequirement, CheckResult, ContextRequirements, ExclusionReason, PolicyConstraints, ReadinessStatus, StrategyDecision } from "./types";

export const STRATEGY_VERSION = "v3.b02.1";

export function assessReadiness(t: CandidateTarget): { readiness: ReadinessStatus; reasons: ExclusionReason[] } {
  if (t.status === "DISABLED") return { readiness: "DISABLED", reasons: ["TARGET_DISABLED"] };
  const r: ExclusionReason[] = [];
  if (!t.modelActive) r.push("MODEL_INACTIVE");
  if (t.kind === "MANAGED") {
    if (t.providerConnected !== true) r.push("PROVIDER_NOT_CONNECTED");
  } else {
    // A node being ONLINE is necessary, never sufficient: runtime and model links must also hold.
    if (t.nodeStatus !== "ONLINE" && t.nodeStatus !== "DEGRADED") r.push("NODE_NOT_ONLINE");
    if (t.runtimeOnNode !== true) r.push("RUNTIME_NOT_ON_NODE");
    if (t.modelOnRuntime !== true) r.push("MODEL_NOT_ON_RUNTIME");
  }
  if (r.length) return { readiness: "UNAVAILABLE", reasons: r };
  return { readiness: t.kind === "NODE" && t.nodeStatus === "DEGRADED" ? "DEGRADED" : "READY", reasons: [] };
}

function effectiveContext(t: CandidateTarget): number | null {
  const c = t.contextWindow;
  return c.maxSafe ?? c.effective ?? c.verified ?? c.advertised ?? null;
}

export function evaluateExecutionStrategy(input: {
  requiredCapabilities: string[]; context?: ContextRequirements | undefined;
  policy?: PolicyConstraints | undefined;
  candidates: CandidateTarget[]; strategyVersion?: string | undefined;
}): StrategyDecision {
  const version = input.strategyVersion ?? STRATEGY_VERSION;
  const { keys, unknown } = normalizeCapabilities(input.requiredCapabilities);
  const requirements: CapabilityRequirement[] = keys.map((capability) => ({ capability, required: true }));
  const policy = input.policy ?? {};
  const tokens = input.context?.estimatedInputTokens;

  const evals: CandidateEvaluation[] = [...input.candidates].sort((a, b) => a.id.localeCompare(b.id)).map((t) => {
    const ex: ExclusionReason[] = [];
    const { readiness, reasons } = assessReadiness(t);
    ex.push(...reasons);
    const have = new Set(t.evidence.map((e) => e.capability));
    const verified = new Set(t.evidence.filter((e) => e.level !== "ADVERTISED").map((e) => e.capability));
    // Unknown requested names can't be matched; treat as missing rather than ignoring them.
    const missing = keys.filter((k) => !have.has(k));
    if (missing.length || unknown.length) ex.push("CAPABILITY_MISSING");
    const unverified = keys.filter((k) => have.has(k) && !verified.has(k));

    const ctx = effectiveContext(t);
    const context: CheckResult = tokens == null ? "NOT_REQUIRED" : ctx == null ? "NO_EVIDENCE" : tokens <= ctx ? "PASS" : "FAIL";
    if (context === "FAIL") ex.push("CONTEXT_TOO_LARGE");

    const setCheck = (want: string | undefined, have: string[], reason: ExclusionReason): CheckResult => {
      if (!want) return "NOT_REQUIRED";
      if (!have.length) { ex.push(reason); return "NO_EVIDENCE"; } // mandatory constraint without evidence cannot pass
      if (have.includes(want)) return "PASS";
      ex.push(reason); return "FAIL";
    };
    const privacy = setCheck(policy.privacyClass, t.privacyClasses, "PRIVACY_INCOMPATIBLE");
    const residency = setCheck(policy.residencyRegion, t.residencyRegions, "RESIDENCY_INCOMPATIBLE");
    const sovereignty = setCheck(policy.sovereigntyClass, t.sovereigntyClass ? [t.sovereigntyClass] : [], "SOVEREIGNTY_INCOMPATIBLE");

    const numCheck = (limit: number | undefined, value: number | null, reason: ExclusionReason): CheckResult => {
      if (limit == null) return "NOT_REQUIRED";
      if (value == null) { ex.push(reason); return "NO_EVIDENCE"; }
      if (value <= limit) return "PASS";
      ex.push(reason); return "FAIL";
    };
    const latency = numCheck(policy.maxLatencyMs, t.estimatedLatencyMs, "LATENCY_EXCEEDED");
    const cost = numCheck(policy.maxCostPer1MInputUsd, t.inputCostPer1M, "COST_EXCEEDED");

    const exclusions = [...new Set(ex)];
    return {
      targetId: t.id, slug: t.slug, eligible: exclusions.length === 0, readiness, exclusions,
      checks: {
        availability: reasons.length ? "FAIL" : "PASS", capability: missing.length || unknown.length ? "FAIL" : keys.length ? "PASS" : "NOT_REQUIRED",
        context, privacy, residency, sovereignty, latency, cost,
      },
      missingCapabilities: missing, unverifiedCapabilities: unverified, rank: null, rankKey: null,
    };
  });

  // Ranking policy v1 (deterministic): READY before DEGRADED, fewer unverified capabilities,
  // lower known cost (unknown last), lower known latency (unknown last), then slug, then id.
  const byId = new Map(input.candidates.map((t) => [t.id, t]));
  const eligible = evals.filter((e) => e.eligible);
  for (const e of eligible) {
    const t = byId.get(e.targetId)!;
    e.rankKey = [e.readiness === "READY" ? 0 : 1, e.unverifiedCapabilities.length, t.inputCostPer1M ?? Number.MAX_SAFE_INTEGER, t.estimatedLatencyMs ?? Number.MAX_SAFE_INTEGER, t.slug, t.id];
  }
  eligible.sort((a, b) => {
    for (let i = 0; i < a.rankKey!.length; i++) {
      const x = a.rankKey![i], y = b.rankKey![i];
      if (x === y) continue;
      return typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    }
    return 0;
  });
  eligible.forEach((e, i) => { e.rank = i + 1; });

  const status: StrategyDecision["status"] = !input.candidates.length ? "NO_TARGETS" : eligible.length ? "EVALUATED" : "NO_ELIGIBLE_TARGET";
  const selected = eligible[0]?.targetId ?? null;
  const reason = status === "NO_TARGETS" ? "No execution targets are registered for this organisation."
    : status === "NO_ELIGIBLE_TARGET" ? `None of ${evals.length} targets met every mandatory constraint; nothing was selected.`
    : `Observed choice ${eligible[0]?.slug} (rank 1 of ${eligible.length} eligible) under ranking policy ${version}. Shadow only — not executed.`;

  return {
    strategyVersion: version, mode: "SHADOW", dispatchable: false, status, requirements, unknownCapabilities: unknown,
    candidates: evals, selectedTargetId: selected, fallbackTargetIds: eligible.slice(1).map((e) => e.targetId), reason,
  };
}

/**
 * The no-dispatch barrier. There is deliberately no implementation of target dispatch in this build;
 * any caller attempting it gets a hard error regardless of flags or roles.
 */
export class TargetDispatchProhibitedError extends Error {
  readonly code = "TARGET_DISPATCH_PROHIBITED";
  constructor() { super("Execution-target dispatch is not implemented; V2 routing is authoritative."); }
}
export function dispatchExecutionTarget(_decision: StrategyDecision, _targetId: string): never {
  throw new TargetDispatchProhibitedError();
}
