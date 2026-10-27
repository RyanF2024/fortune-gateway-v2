import { admitCutover, cohortBucket, type Rollout } from "./cutover";
import { FabricBlocked, type DispatchScope } from "./dispatch-policy";
import { readPolicy, dispatchCandidates, revalidateDispatch } from "./dispatch.server";
import { loadCandidateTargets } from "./shadow.server";
import { selectDispatchTargets } from "./dispatch-policy";
import { sha256, type Db } from "../runtime/common.server";

export type CutoverContext = { rollout: Rollout | null; arm: "V2" | "V3" | "SHADOW" | "REFUSED"; bucket: number | null; comparisonKey: string };
export async function resolveCutover(db: Db, scope: DispatchScope, subject: string, env: Record<string, string | undefined>, comparison: unknown): Promise<CutoverContext> {
  const { data, error } = await db.from("fabric_rollouts").select("*").eq("organization_id", scope.org).eq("application_id", scope.app);
  if (error) throw new FabricBlocked("CUTOVER_UNAVAILABLE", 503);
  const matching = (data ?? []).filter(r => r.agent_id === null || r.agent_id === scope.agent);
  const specific = matching.filter(r => r.agent_id !== null);
  const selected = specific.length ? specific : matching;
  if (selected.length > 1) throw new FabricBlocked("CUTOVER_AMBIGUOUS");
  const rollout = (selected[0] ?? null) as Rollout | null;
  const bucket = rollout ? await cohortBucket(scope.org, rollout.id, scope.agent, subject) : null;
  const arm = rollout?.state === "SHADOW" ? "SHADOW" : admitCutover(env["EXECUTION_FABRIC_CUTOVER"] === "true", rollout, scope, bucket ?? -1) ? "V3" : "V2";
  return { rollout, arm, bucket, comparisonKey: await sha256(JSON.stringify(comparison)) };
}
export async function recordCutover(db: Db, task: string, decision: string | null, c: CutoverContext) {
  const snapshot = { id: c.rollout?.id ?? null, version: c.rollout?.version ?? null, arm: c.arm, bucket: c.bucket, comparison_key: c.comparisonKey, configuration: c.rollout };
  const writes = await Promise.all([
    db.from("ai_tasks").update({ fabric_rollout_snapshot: snapshot as never }).eq("id", task),
    decision ? db.from("routing_decisions").update({ rollout_id: c.rollout?.id ?? null, rollout_version: c.rollout?.version ?? null, cutover_arm: c.arm }).eq("id", decision) : Promise.resolve({ error: null }),
  ]);
  if (!decision || writes.some(x => x.error)) throw new FabricBlocked("CUTOVER_EVIDENCE_UNAVAILABLE", 503);
}
export async function guardEstablishedPath(db: Db, scope: DispatchScope, proof?: { modelId: string; providerId: string; version: { id: string; model_identifier: string | null } | null; required: string[]; tokens: number; env: Record<string, string | undefined>; fallbacks: number; tools: boolean }) {
  const policy = await readPolicy(db, scope);
  if (!policy) return;
  if (policy.mode === "LOCAL_ONLY") throw new FabricBlocked("LOCAL_ONLY_CUTOVER_REQUIRED");
  // Legacy provider calls cannot enforce the new per-attempt exposure/data contract.
  if (policy.hybrid_safety) throw new FabricBlocked("POLICY_BOUND_CUTOVER_REQUIRED");
  // Legacy retries/fallbacks must not escape the approved target set. Tools/unknown versions
  // cannot establish the Build 03 text-only contract. No inference is sent by this check.
  if (!proof?.version || proof.fallbacks || proof.tools) throw new FabricBlocked("POLICY_BOUND_CUTOVER_REQUIRED");
  const eligible = await dispatchCandidates(db, policy, proof.required, proof.tokens, proof.env);
  const managed = eligible.find(t => t.kind === "MANAGED" && t.modelId === proof.modelId);
  if (!managed) throw new FabricBlocked("V2_POLICY_TARGET_UNAVAILABLE");
  const verified = await revalidateDispatch(db, { scope, policy, targets: [managed], required: proof.required, tokens: proof.tokens, version: proof.version }, managed.id, proof.env);
  if (verified.model.provider_id !== proof.providerId) throw new FabricBlocked("V2_POLICY_PROVIDER_MISMATCH");
}
export async function observeCutover(db: Db, scope: DispatchScope, required: string[], tokens: number) {
  const policy = await readPolicy(db, scope);
  if (!policy) return { eligible: false, reason: "NO_EXECUTION_POLICY" };
  // Evaluation only: never prepare, probe, reserve, consume a permit or call an adapter.
  const targets = selectDispatchTargets(policy, await loadCandidateTargets(db, scope.org), required, tokens);
  return { eligible: targets.length > 0, target_ids: targets.map(t => t.id), policy_id: policy.id, policy_version: policy.version, test_only: true };
}
export async function evaluateCutover(db: Db, c: CutoverContext | null) {
  if (!c?.rollout || !["V3", "REFUSED"].includes(c.arm)) return;
  const { error } = await db.rpc("fabric_rollout_evaluate", { _id: c.rollout.id });
  if (error) console.error("[cutover] safety evaluation unavailable", c.rollout.id);
  // Each new reservation also evaluates the same rules under the rollout row lock.
}