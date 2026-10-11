// V3 shadow observer. Reads registries, runs the pure evaluator, and writes only its own
// execution_strategies row plus the nullable V3 references on the routing decision.
// It never calls a model, provider, runtime, node or tool, and never touches permits or billing.
import { normalizeCapability } from "./capabilities";
import { evaluateExecutionStrategy } from "./evaluate";
import type { CandidateTarget, CapabilityEvidence, PolicyConstraints, StrategyDecision } from "./types";

/** Server-side flag only. Defaults to off; no request field can change it. */
export function isExecutionFabricShadowEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env["EXECUTION_FABRIC_SHADOW"] === "true";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export async function loadCandidateTargets(db: Db, org: string): Promise<CandidateTarget[]> {
  const { data: targets } = await db.from("execution_targets").select("*").eq("organization_id", org);
  if (!targets?.length) return [];
  const ids = (k: string) => [...new Set(targets.map((t: any) => t[k]).filter(Boolean))] as string[];
  const modelIds = ids("model_id"), runtimeIds = ids("runtime_id"), nodeIds = ids("compute_node_id"), providerIds = ids("provider_id");
  const [m, p, n, nr, rm, nc] = await Promise.all([
    db.from("models").select("id, status, capabilities, context_window, input_cost_per_unit").eq("organization_id", org).in("id", modelIds),
    providerIds.length ? db.from("providers").select("id, status").eq("organisation_id", org).in("id", providerIds) : { data: [] },
    nodeIds.length ? db.from("compute_nodes").select("id, status").eq("organization_id", org).in("id", nodeIds) : { data: [] },
    nodeIds.length ? db.from("node_runtimes").select("node_id, runtime_id").in("node_id", nodeIds) : { data: [] },
    runtimeIds.length ? db.from("runtime_models").select("runtime_id, model_id, capabilities").in("runtime_id", runtimeIds) : { data: [] },
    nodeIds.length ? db.from("node_capabilities").select("node_id, capability, source").in("node_id", nodeIds) : { data: [] },
  ]);
  const models = new Map((m.data ?? []).map((x: any) => [x.id, x]));
  const provs = new Map((p.data ?? []).map((x: any) => [x.id, x]));
  const nodes = new Map((n.data ?? []).map((x: any) => [x.id, x]));
  return targets.map((t: any): CandidateTarget => {
    const model: any = models.get(t.model_id);
    const ev: CapabilityEvidence[] = [];
    const add = (name: string, level: CapabilityEvidence["level"], source: string) => { const k = normalizeCapability(name); if (k) ev.push({ capability: k, level, source }); };
    for (const c of model?.capabilities ?? []) add(c, "ADVERTISED", "models.capabilities");
    const link = (rm.data ?? []).find((x: any) => x.runtime_id === t.runtime_id && x.model_id === t.model_id);
    if (link?.capabilities && typeof link.capabilities === "object") for (const k of Object.keys(link.capabilities)) add(k, "ADVERTISED", "runtime_models.capabilities");
    for (const c of (nc.data ?? []).filter((x: any) => x.node_id === t.compute_node_id)) add(c.capability, c.source === "OBSERVED" ? "OBSERVED" : "ADVERTISED", `node_capabilities.${c.source}`);
    const prov: any = t.provider_id ? provs.get(t.provider_id) : null;
    const node: any = t.compute_node_id ? nodes.get(t.compute_node_id) : null;
    return {
      id: t.id, slug: t.slug, kind: t.target_kind, status: t.status,
      modelId: t.model_id, modelActive: model?.status === "ACTIVE", runtimeId: t.runtime_id, computeNodeId: t.compute_node_id,
      providerConnected: t.target_kind === "MANAGED" ? (prov ? prov.status === "CONFIGURED" : false) : null,
      nodeStatus: node?.status ?? null,
      runtimeOnNode: t.target_kind === "NODE" ? (nr.data ?? []).some((x: any) => x.node_id === t.compute_node_id && x.runtime_id === t.runtime_id) : null,
      modelOnRuntime: t.runtime_id ? !!link : null,
      evidence: ev,
      contextWindow: { advertised: t.context_window_advertised ?? model?.context_window ?? null, verified: t.context_window_verified, effective: t.context_window_effective, maxSafe: t.maximum_safe_context_window },
      privacyClasses: t.privacy_classes_supported ?? [], residencyRegions: t.residency_regions ?? [], sovereigntyClass: t.sovereignty_class,
      estimatedLatencyMs: t.estimated_latency_ms, inputCostPer1M: model?.input_cost_per_unit != null ? Number(model.input_cost_per_unit) : null,
    };
  });
}

/** Fail-open observation: any error is logged and swallowed so the live V2 request is unaffected. */
export async function observeShadowStrategy(db: Db, p: {
  org: string; taskId: string; traceId: string; routingDecisionId: string | null;
  requiredCapabilities: string[]; estimatedInputTokens?: number; policy?: PolicyConstraints;
  liveModelId: string; liveProviderId: string | null;
}, env: Record<string, string | undefined> = process.env): Promise<StrategyDecision | null> {
  if (!isExecutionFabricShadowEnabled(env)) return null;
  try {
    const candidates = await loadCandidateTargets(db, p.org);
    const d = evaluateExecutionStrategy({ requiredCapabilities: p.requiredCapabilities, context: { estimatedInputTokens: p.estimatedInputTokens }, policy: p.policy as PolicyConstraints | undefined, candidates });
    const sel = candidates.find((c) => c.id === d.selectedTargetId);
    const { data: row } = await db.from("execution_strategies").insert({
      organization_id: p.org, task_id: p.taskId, routing_decision_id: p.routingDecisionId, trace_id: p.traceId,
      strategy_version: d.strategyVersion, status: d.status,
      capability_requirements: d.requirements, context_requirements: { estimated_input_tokens: p.estimatedInputTokens ?? null }, policy_constraints: p.policy ?? {},
      selected_target_id: d.selectedTargetId, selected_model_id: sel?.modelId ?? null, selected_runtime_id: sel?.runtimeId ?? null, selected_compute_node_id: sel?.computeNodeId ?? null,
      fallback_target_ids: d.fallbackTargetIds, live_model_id: p.liveModelId, live_provider_id: p.liveProviderId,
      routing_reason: d.reason, evaluation: { candidates: d.candidates, unknown_capabilities: d.unknownCapabilities },
    }).select("id").single();
    if (row && p.routingDecisionId) {
      await db.from("routing_decisions").update({ execution_strategy_id: row.id, execution_target_id: d.selectedTargetId }).eq("id", p.routingDecisionId);
    }
    return d;
  } catch (e) {
    console.error("[fabric-shadow] observation failed (ignored)", p.traceId, e);
    return null;
  }
}
