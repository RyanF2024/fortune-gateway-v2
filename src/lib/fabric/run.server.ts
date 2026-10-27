// Build 03 controlled dispatch: runs a policy-bound request on an approved target, inside the shared runtime task.
// Every attempt re-checks the four switches, policy, target, ASSURE approval, ACCEPT permit and spending first.
import { FabricBlocked, type DispatchScope } from "./dispatch-policy";
import { prepareFabric, revalidateDispatch, type FabricPlan } from "./dispatch.server";
import { enforceDispatchControls, transportOrigins } from "./endpoint";
import { runLocalAdapter, type LocalResult } from "./openai-adapter.server";
import { type GatewayMessage, type ReasoningEffort } from "../runtime/gateway-adapter.server";
import type { Db } from "../runtime/common.server";
import type { Rollout } from "./cutover";
import { destinationAllowed, exposureReservation, hybridSafetySchema, remainingDeadline, failureAction, suppliedMessagesAllowed, completionEvidence } from "./hybrid-safety";
import { runSafeManaged } from "./managed-safe.server";
export { failureAction } from "./hybrid-safety";

type Db2 = Db | any;
export type FabricCtx = {
  db: Db2; env: Record<string, string | undefined>; scope: DispatchScope; taskId: string; traceId: string; decisionId: string | null; cutover?: Rollout | null;
  version: { id: string; model_identifier: string | null } | null; required: string[]; mode: string; tools: boolean; requestedModel?: string | undefined;
  input: GatewayMessage[]; maxRetries: number; timeoutMs: number; effort: ReasoningEffort; signal: AbortSignal;
  emit: (type: string, payload?: Record<string, unknown>, exec?: string | null) => void; isCancelled: () => Promise<boolean>;
  deadlineAt?: number;
};
export type FabricOutcome =
  | { ok: true; text: string; inputTokens: number; outputTokens: number; costUsd: number; costKnown: boolean; modelId: string; providerId: string; targetId: string; attempts: number; fallbackUsed: boolean; finishReason: string; modelName: string }
  | { ok: false; status: number; code: string; message: string; attempts: number };

export const estimateReservation = exposureReservation;

/** Returns null when no execution policy covers the request (normal V2 path continues). Throws FabricBlocked for fail-closed refusals. */
export async function planFabric(c: FabricCtx): Promise<FabricPlan | null> {
  return prepareFabric(c.db, { scope: c.scope, version: c.version, required: c.required, tokens: new TextEncoder().encode(JSON.stringify(c.input)).length, mode: c.mode, tools: c.tools, ...(c.requestedModel ? { requestedModel: c.requestedModel } : {}) }, c.env);
}

export async function runFabric(c: FabricCtx, plan: FabricPlan): Promise<FabricOutcome> {
  const { db } = c;
  const safety = hybridSafetySchema.safeParse(plan.policy.hybrid_safety);
  if (!safety.success || plan.policy.max_task_cost_usd === null) return { ok: false, status: 403, code: "HYBRID_SAFETY_REQUIRED", message: "Explicit data and spending authority is required.", attempts: 0 };
  if (c.mode !== "sync" || c.tools || !suppliedMessagesAllowed(c.input)) return { ok: false, status: 422, code: "LOCAL_OPERATION_UNSUPPORTED", message: "Only bounded supplied plain-text messages are supported.", attempts: 0 };
  const deadline = Math.min(c.deadlineAt ?? Infinity, Date.now() + Math.min(c.timeoutMs, safety.data.deadline_ms));
  const linked = await db.from("ai_tasks").update({ fabric_policy_id: plan.policy.id }).eq("id", c.taskId);
  if (linked.error) return { ok: false, status: 503, code: "EXECUTION_EVIDENCE_UNAVAILABLE", message: "The policy could not be recorded; nothing was sent.", attempts: 0 };
  c.emit("FABRIC_POLICY_APPLIED", { policy_id: plan.policy.id, policy_version: plan.policy.version, mode: plan.policy.mode, targets: plan.targets.map((t) => t.id) });
  let attempts = 0; let last: { status: number; code: string; message: string } = { status: 422, code: "NO_AUTHORISED_READY_TARGET", message: "No target could be used." };
  let parentExec: string | null = null;
  const stop = async (f: typeof last): Promise<FabricOutcome> => {
    const closed = await db.from("ai_tasks").update({ fabric_reservation_closed: true }).eq("id", c.taskId);
    return { ok: false, ...(closed.error ? { status: 503, code: "RECONCILIATION_REQUIRED", message: "Execution evidence could not be settled; do not resend automatically." } : f), attempts };
  };

  for (let ti = 0; ti < Math.min(plan.targets.length, 1); ti++) {
    const planned = plan.targets[ti];
    if (!planned) continue;
    if (ti > 0) c.emit("FABRIC_FALLBACK", { from: plan.targets[ti - 1]?.id, to: planned.id, after: last.code });
    for (let r = 0; r < safety.data.max_attempts; r++) {
      try {
        if (c.signal.aborted || await c.isCancelled()) return stop({ status: 409, code: "CANCELLED", message: "The task was cancelled." });
      } catch { return stop({ status: 503, code: "TASK_STATE_UNAVAILABLE", message: "The current task state could not be verified; nothing was sent." }); }
      if (r > 0) await new Promise((res) => setTimeout(res, Math.min(8000, 500 * 2 ** (r - 1))));
      let rv: Awaited<ReturnType<typeof revalidateDispatch>>;
      try {
        rv = await revalidateDispatch(db, plan, planned.id, c.env);
        const { data: permit, error } = await db.rpc("fabric_valid_permit", { _org: c.scope.org, _agent: c.scope.agent, _version: plan.version.id });
        if (error || !permit) throw new FabricBlocked("ACCEPT_PERMIT_REQUIRED");
      } catch (e) {
        const code = e instanceof FabricBlocked ? e.code : "REVALIDATION_FAILED";
        c.emit("FABRIC_BLOCKED", { target: planned.id, code });
        return stop({ status: e instanceof FabricBlocked ? e.status : 503, code, message: `Dispatch refused: ${code.replaceAll("_", " ").toLowerCase()}.` });
      }
      const { target, model, transport } = rv;
      if (!destinationAllowed(safety.data, plan.policy.mode, target)) return stop({ status: 403, code: "DATA_DESTINATION_BLOCKED", message: "This destination cannot receive these messages." });
      // Reserve the full registered model context ceiling, not a character/token guess.
      const inTok = Number(model.context_window);
      if (remainingDeadline(deadline) === 0) return stop({ status: 504, code: "DEADLINE_EXCEEDED", message: "The execution deadline expired before dispatch." });
      const rates = target.kind === "NODE"
        ? { input: transport?.input_rate_usd === null || transport?.input_rate_usd === undefined ? null : Number(transport.input_rate_usd), output: transport?.output_rate_usd === null || transport?.output_rate_usd === undefined ? null : Number(transport.output_rate_usd) }
        : { input: model.input_cost_per_unit == null ? null : Number(model.input_cost_per_unit), output: model.output_cost_per_unit == null ? null : Number(model.output_cost_per_unit) };
      const estimate = estimateReservation(rates, inTok, plan.policy.max_output_tokens);
      if (estimate === null) return stop({ status: 422, code: "PRICING_REQUIRED", message: "This target has no approved price, so a spending limit cannot be enforced." });
      if (c.cutover) {
        if (c.env["EXECUTION_FABRIC_CUTOVER"] !== "true") return stop({ status: 403, code: "CUTOVER_DISABLED", message: "Cutover is disabled." });
        const { data: admitted, error: ae } = await db.rpc("fabric_cutover_reserve", { _id: c.cutover.id, _version: c.cutover.version, _task: c.taskId, _target: target.id, _estimate: estimate });
        if (ae || admitted !== true) return stop({ status: 403, code: "CUTOVER_ADMISSION_REFUSED", message: "Rollout changed, paused, exceeded its caps, or pricing is unavailable." });
      }
      const { data: reserved, error: re } = await db.rpc("reserve_fabric_spend", { _task: c.taskId, _amount: estimate ?? 0 });
      if (re || reserved !== true) return stop({ status: 402, code: "SPEND_LIMIT_REACHED", message: "This request would exceed its spending limit." });

      attempts++;
      const { data: exec, error: execError }: { data: { id: string } | null; error: { code?: string } | null } = await db.from("ai_executions").insert({
        task_id: c.taskId, organization_id: c.scope.org, application_id: c.scope.app, agent_id: c.scope.agent, attempt_number: attempts,
        provider_id: model.provider_id, model_id: model.id, routing_decision_id: c.decisionId, trace_id: c.traceId, response_type: "text",
        execution_target_id: target.id, parent_execution_id: parentExec, dispatch_evidence: { policy_id: plan.policy.id, policy_version: plan.policy.version, permit_id: rv.permitId, privacy_check: "PASS", data_contract: "SUPPLIED_MESSAGES_ONLY", readiness_check: "REVALIDATED", kind: target.kind, reserved_usd: estimate, cost_known: false, rollout_id: c.cutover?.id ?? null, rollout_version: c.cutover?.version ?? null } as never,
      }).select("id").single();
      if (execError?.code === "23505") return { ok: false, status: 409, code: "EXECUTION_ALREADY_CLAIMED", message: "This task already has a Fabric attempt; inspect its existing evidence instead of resending.", attempts: 0 };
      if (execError || !exec) return stop({ status: 503, code: "EXECUTION_EVIDENCE_UNAVAILABLE", message: "Execution could not be recorded. Nothing was sent by this worker; reserved exposure remains held." });
      const execId: string | null = exec?.id ?? null; parentExec = execId ?? parentExec;
      c.emit("EXECUTION_STARTED", { attempt: attempts, model: model.model_identifier, target: target.id, kind: target.kind }, execId);

      // Database admission and the durable attempt claim may consume the deadline or race
      // cancellation/approval withdrawal. Recheck at the final network boundary.
      try {
        if (remainingDeadline(deadline) === 0) throw new FabricBlocked("DEADLINE_EXCEEDED", 504);
        if (c.signal.aborted || await c.isCancelled()) throw new FabricBlocked("CANCELLED_BEFORE_DISPATCH", 409);
        const final = await revalidateDispatch(db, plan, target.id, c.env);
        if (JSON.stringify(final.model) !== JSON.stringify(model) || JSON.stringify(final.transport) !== JSON.stringify(transport) || final.permitId !== rv.permitId) throw new FabricBlocked("DISPATCH_AUTHORITY_CHANGED");
        if (remainingDeadline(deadline) === 0) throw new FabricBlocked("DEADLINE_EXCEEDED", 504);
        if (c.signal.aborted) throw new FabricBlocked("CANCELLED_BEFORE_DISPATCH", 409);
      } catch (error) {
        const code = error instanceof FabricBlocked ? error.code : "REVALIDATION_FAILED";
        const record = await db.from("ai_executions").update({ status: "FAILED", error_code: code, completed_at: new Date().toISOString(), dispatch_evidence: { completion: "NOT_STARTED", recovery: "STOP", reserved_usd: estimate, cost_known: false, policy_id: plan.policy.id, policy_version: plan.policy.version } }).eq("id", execId);
        return stop({ status: record.error ? 503 : error instanceof FabricBlocked ? error.status : 503, code: record.error ? "RECONCILIATION_REQUIRED" : code, message: "Dispatch stopped before sending. Reserved exposure remains held for review." });
      }

      const ctrl = new AbortController(); let why: "timeout" | "cancelled" | null = null;
      const timer = setTimeout(() => { why = "timeout"; ctrl.abort(); }, remainingDeadline(deadline));
      const onAbort = () => { why = "cancelled"; ctrl.abort(); }; c.signal.addEventListener("abort", onAbort);
      if (c.signal.aborted) onAbort();
      let polling = false;
      const poll = setInterval(async () => { if (polling) return; polling = true; try { if (await c.isCancelled()) { why = "cancelled"; ctrl.abort(); } } catch { why = "cancelled"; ctrl.abort(); } finally { polling = false; } }, 2000);
      const t0 = Date.now();
      let result: LocalResult;
      try {
        if (ctrl.signal.aborted) {
          result = { ok: false, status: 409, code: "CANCELLED_BEFORE_DISPATCH", message: "Cancelled before sending", retryable: false };
        } else if (target.kind === "NODE") {
          // Same four switches checked again at the network seam.
          enforceDispatchControls(c.env, c.scope, transport.endpoint);
          result = await runLocalAdapter({ endpoint: transport.endpoint, origins: transportOrigins(c.env), secret: transport.endpoint_secret, model: model.model_identifier, messages: c.input, maxOutput: plan.policy.max_output_tokens, signal: ctrl.signal });
        } else {
          const m = await runSafeManaged({ model: model.model_identifier, messages: c.input, signal: ctrl.signal, effort: c.effort, maxOutput: plan.policy.max_output_tokens, runId: `${c.taskId}:${execId}` });
          result = m.ok ? { ...m, usageKnown: true } : m;
        }
      } catch (e) {
        result = { ok: false, status: 403, code: e instanceof FabricBlocked ? e.code : "DISPATCH_OUTCOME_UNCERTAIN", message: "dispatch refused", retryable: false };
      } finally { clearTimeout(timer); clearInterval(poll); c.signal.removeEventListener("abort", onAbort); }
      const latency = Date.now() - t0;

      if (result.ok && (ctrl.signal.aborted || remainingDeadline(deadline) === 0)) result = { ok: false, status: 504, code: "DISPATCH_OUTCOME_UNCERTAIN", message: "The execution deadline expired; remote completion needs reconciliation.", retryable: false };
      if (result.ok && (result.inputTokens > inTok || result.outputTokens > plan.policy.max_output_tokens || !result.usageKnown)) result = { ok: false, status: 502, code: "DISPATCH_OUTCOME_UNCERTAIN", message: "Usage could not be verified within the approved exposure.", retryable: false };
      if (result.ok) {
        const costKnown = !!result.usageKnown && rates.input !== null && rates.output !== null;
        const cost = costKnown && rates.input !== null && rates.output !== null ? (result.inputTokens * rates.input + result.outputTokens * rates.output) / 1_000_000 : 0;
        const completed = await db.from("ai_executions").update({ status: "COMPLETED", completed_at: new Date().toISOString(), latency_ms: latency, input_tokens: result.inputTokens, output_tokens: result.outputTokens, total_tokens: result.inputTokens + result.outputTokens, estimated_cost: estimate ?? 0, actual_cost: cost, finish_reason: result.finishReason, dispatch_evidence: { policy_id: plan.policy.id, policy_version: plan.policy.version, permit_id: rv.permitId, privacy_check: "PASS", data_contract: "SUPPLIED_MESSAGES_ONLY", readiness_check: "REVALIDATED", kind: target.kind, reserved_usd: estimate, cost_known: costKnown, rollout_id: c.cutover?.id ?? null, rollout_version: c.cutover?.version ?? null } as never }).eq("id", execId);
        if (completed.error) return stop({ status: 503, code: "RECONCILIATION_REQUIRED", message: "The result could not be recorded; do not resend automatically." });
        const routed = c.decisionId ? await db.from("routing_decisions").update({ dispatched_target_id: target.id, execution_policy_id: plan.policy.id, dispatch_evidence: { permit_id: rv.permitId, kind: target.kind, attempts, cost_known: costKnown } as never }).eq("id", c.decisionId) : { error: null };
        if (routed.error) return stop({ status: 503, code: "RECONCILIATION_REQUIRED", message: "Routing evidence could not be settled." });
        const closed = await db.from("ai_tasks").update({ fabric_reservation_closed: true, cost_amount: cost }).eq("id", c.taskId);
        if (closed.error) return stop({ status: 503, code: "RECONCILIATION_REQUIRED", message: "Spending evidence could not be settled." });
        c.emit("EXECUTION_COMPLETED", { attempt: attempts, target: target.id, input_tokens: result.inputTokens, output_tokens: result.outputTokens, cost_usd: costKnown ? cost : null }, execId);
        return { ok: true, text: result.text, inputTokens: result.inputTokens, outputTokens: result.outputTokens, costUsd: cost, costKnown, modelId: model.id, modelName: model.name, providerId: model.provider_id, targetId: target.id, attempts, fallbackUsed: ti > 0, finishReason: result.finishReason };
      }
      const code = why ? "DISPATCH_OUTCOME_UNCERTAIN" : result.code;
      const failed = await db.from("ai_executions").update({ dispatch_evidence: { policy_id: plan.policy.id, policy_version: plan.policy.version, kind: target.kind, privacy_check: "PASS", data_contract: "SUPPLIED_MESSAGES_ONLY", readiness_check: "REVALIDATED", reserved_usd: estimate, cost_known: false, completion: completionEvidence(code), recovery: "STOP", cause: why ?? code }, status: "FAILED", error_code: code, completed_at: new Date().toISOString(), latency_ms: latency }).eq("id", execId);
      if (failed.error) return stop({ status: 503, code: "RECONCILIATION_REQUIRED", message: "The remote failure could not be recorded." });
      c.emit("PROVIDER_RESPONSE", { ok: false, status: result.status, code, target: target.id }, execId);
      last = { status: code === "TIMEOUT" ? 504 : result.status, code, message: "Execution stopped; no automatic resend or fallback is permitted." };
      const action = failureAction(code, !why && result.retryable);
      if (action === "stop") return stop(last);

    }
  }
  return stop(last);
}
