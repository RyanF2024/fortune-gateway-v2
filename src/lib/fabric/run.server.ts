// Build 03 controlled dispatch: runs a policy-bound request on an approved target, inside the shared runtime task.
// Every attempt re-checks the four switches, policy, target, ASSURE approval, ACCEPT permit and spending first.
import { FabricBlocked, type DispatchScope } from "./dispatch-policy";
import { prepareFabric, revalidateDispatch, type FabricPlan } from "./dispatch.server";
import { enforceDispatchControls, transportOrigins } from "./endpoint";
import { runLocalAdapter, type LocalResult } from "./openai-adapter.server";
import { runManagedAdapter, type GatewayMessage, type ReasoningEffort } from "../runtime/gateway-adapter.server";
import type { Db } from "../runtime/common.server";
import type { Rollout } from "./cutover";

type Db2 = Db | any;
export type FabricCtx = {
  db: Db2; env: Record<string, string | undefined>; scope: DispatchScope; taskId: string; traceId: string; decisionId: string | null; cutover?: Rollout | null;
  version: { id: string; model_identifier: string | null } | null; required: string[]; mode: string; tools: boolean; requestedModel?: string | undefined;
  input: GatewayMessage[]; maxRetries: number; timeoutMs: number; effort: ReasoningEffort; signal: AbortSignal;
  emit: (type: string, payload?: Record<string, unknown>, exec?: string | null) => void; isCancelled: () => Promise<boolean>;
};
export type FabricOutcome =
  | { ok: true; text: string; inputTokens: number; outputTokens: number; costUsd: number; costKnown: boolean; modelId: string; providerId: string; targetId: string; attempts: number; fallbackUsed: boolean; finishReason: string; modelName: string }
  | { ok: false; status: number; code: string; message: string; attempts: number };

/** Pure: estimated worst-case cost for the spending reservation; null when no defensible price exists. */
export function estimateReservation(rates: { input: number | null; output: number | null }, inputTokens: number, maxOutput: number): number | null {
  if (rates.input === null || rates.output === null || !Number.isFinite(rates.input) || !Number.isFinite(rates.output)) return null;
  return (inputTokens * rates.input + maxOutput * rates.output) / 1_000_000;
}
/** Pure: which failures may be retried on the same target, and which may move on to the next allowed target. */
export function failureAction(code: string, retryable: boolean): "retry" | "next" | "stop" {
  if (retryable) return "retry";
  // An uncertain outcome might already have run; credentials/policy failures are never papered over.
  if (["DISPATCH_OUTCOME_UNCERTAIN", "LOCAL_AUTH_REJECTED", "ENDPOINT_NOT_APPROVED", "ENDPOINT_REDIRECT_BLOCKED", "LOCAL_OPERATION_UNSUPPORTED", "LOCAL_REQUEST_INVALID", "LOCAL_REQUEST_TOO_LARGE", "CANCELLED", "TIMEOUT"].includes(code)) return "stop";
  return "next";
}

/** Returns null when no execution policy covers the request (normal V2 path continues). Throws FabricBlocked for fail-closed refusals. */
export async function planFabric(c: FabricCtx): Promise<FabricPlan | null> {
  return prepareFabric(c.db, { scope: c.scope, version: c.version, required: c.required, tokens: Math.ceil(JSON.stringify(c.input).length / 4), mode: c.mode, tools: c.tools, ...(c.requestedModel ? { requestedModel: c.requestedModel } : {}) }, c.env);
}

export async function runFabric(c: FabricCtx, plan: FabricPlan): Promise<FabricOutcome> {
  const { db } = c;
  await db.from("ai_tasks").update({ fabric_policy_id: plan.policy.id }).eq("id", c.taskId);
  c.emit("FABRIC_POLICY_APPLIED", { policy_id: plan.policy.id, policy_version: plan.policy.version, mode: plan.policy.mode, targets: plan.targets.map((t) => t.id) });
  let attempts = 0; let last: { status: number; code: string; message: string } = { status: 422, code: "NO_AUTHORISED_READY_TARGET", message: "No target could be used." };
  let parentExec: string | null = null;
  const stop = async (f: typeof last): Promise<FabricOutcome> => { await db.from("ai_tasks").update({ fabric_reservation_closed: true }).eq("id", c.taskId); return { ok: false, ...f, attempts }; };

  for (let ti = 0; ti < plan.targets.length; ti++) {
    const planned = plan.targets[ti];
    if (!planned) continue;
    if (ti > 0) c.emit("FABRIC_FALLBACK", { from: plan.targets[ti - 1]?.id, to: planned.id, after: last.code });
    for (let r = 0; r <= c.maxRetries; r++) {
      if (c.signal.aborted || await c.isCancelled()) return stop({ status: 409, code: "CANCELLED", message: "The task was cancelled." });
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
      const inTok = Math.ceil(JSON.stringify(c.input).length / 4);
      const rates = target.kind === "NODE"
        ? { input: transport?.input_rate_usd === null || transport?.input_rate_usd === undefined ? null : Number(transport.input_rate_usd), output: transport?.output_rate_usd === null || transport?.output_rate_usd === undefined ? null : Number(transport.output_rate_usd) }
        : { input: Number(model.input_cost_per_unit), output: Number(model.output_cost_per_unit) };
      const estimate = estimateReservation(rates, inTok, plan.policy.max_output_tokens);
      if (c.cutover) {
        if (c.env["EXECUTION_FABRIC_CUTOVER"] !== "true") return stop({ status: 403, code: "CUTOVER_DISABLED", message: "Cutover is disabled." });
        const { data: admitted, error: ae } = await db.rpc("fabric_cutover_reserve", { _id: c.cutover.id, _version: c.cutover.version, _task: c.taskId, _target: target.id, _estimate: estimate });
        if (ae || admitted !== true) return stop({ status: 403, code: "CUTOVER_ADMISSION_REFUSED", message: "Rollout changed, paused, exceeded its caps, or pricing is unavailable." });
      }
      if (estimate === null && plan.policy.max_task_cost_usd !== null) return stop({ status: 422, code: "PRICING_REQUIRED", message: "This target has no approved price, so a spending limit cannot be enforced." });
      const { data: reserved, error: re } = await db.rpc("reserve_fabric_spend", { _task: c.taskId, _amount: estimate ?? 0 });
      if (re || reserved !== true) return stop({ status: 402, code: "SPEND_LIMIT_REACHED", message: "This request would exceed its spending limit." });

      attempts++;
      const { data: exec, error: execError }: { data: { id: string } | null; error: unknown } = await db.from("ai_executions").insert({
        task_id: c.taskId, organization_id: c.scope.org, application_id: c.scope.app, agent_id: c.scope.agent, attempt_number: attempts,
        provider_id: model.provider_id, model_id: model.id, routing_decision_id: c.decisionId, trace_id: c.traceId, response_type: "text",
        execution_target_id: target.id, parent_execution_id: parentExec, dispatch_evidence: { policy_id: plan.policy.id, policy_version: plan.policy.version, permit_id: rv.permitId, kind: target.kind, reserved_usd: estimate, cost_known: false, rollout_id: c.cutover?.id ?? null, rollout_version: c.cutover?.version ?? null } as never,
      }).select("id").single();
      if (execError || !exec) return stop({ status: 503, code: "EXECUTION_EVIDENCE_UNAVAILABLE", message: "Execution could not be recorded. Nothing was sent." });
      const execId: string | null = exec?.id ?? null; parentExec = execId ?? parentExec;
      c.emit("EXECUTION_STARTED", { attempt: attempts, model: model.model_identifier, target: target.id, kind: target.kind }, execId);

      const ctrl = new AbortController(); let why: "timeout" | "cancelled" | null = null;
      const timer = setTimeout(() => { why = "timeout"; ctrl.abort(); }, c.timeoutMs);
      const onAbort = () => { why = "cancelled"; ctrl.abort(); }; c.signal.addEventListener("abort", onAbort);
      const poll = setInterval(async () => { if (await c.isCancelled()) { why = "cancelled"; ctrl.abort(); } }, 2000);
      const t0 = Date.now();
      let result: LocalResult;
      try {
        if (target.kind === "NODE") {
          // Same four switches checked again at the network seam.
          enforceDispatchControls(c.env, c.scope, transport.endpoint);
          result = await runLocalAdapter({ endpoint: transport.endpoint, origins: transportOrigins(c.env), secret: transport.endpoint_secret, model: model.model_identifier, messages: c.input, maxOutput: plan.policy.max_output_tokens, signal: ctrl.signal });
        } else {
          const m = await runManagedAdapter(model.model_identifier, c.input, ctrl.signal, undefined, undefined, c.effort);
          result = m.ok ? { ...m, usageKnown: true } : m;
        }
      } catch (e) {
        result = { ok: false, status: 403, code: e instanceof FabricBlocked ? e.code : "DISPATCH_OUTCOME_UNCERTAIN", message: "dispatch refused", retryable: false };
      } finally { clearTimeout(timer); clearInterval(poll); c.signal.removeEventListener("abort", onAbort); }
      const latency = Date.now() - t0;

      if (result.ok) {
        const costKnown = !!result.usageKnown && rates.input !== null && rates.output !== null;
        const cost = costKnown && rates.input !== null && rates.output !== null ? (result.inputTokens * rates.input + result.outputTokens * rates.output) / 1_000_000 : 0;
        if (execId) await db.from("ai_executions").update({ status: "COMPLETED", completed_at: new Date().toISOString(), latency_ms: latency, input_tokens: result.inputTokens, output_tokens: result.outputTokens, total_tokens: result.inputTokens + result.outputTokens, estimated_cost: estimate ?? 0, actual_cost: cost, finish_reason: result.finishReason, dispatch_evidence: { policy_id: plan.policy.id, policy_version: plan.policy.version, permit_id: rv.permitId, kind: target.kind, reserved_usd: estimate, cost_known: costKnown, rollout_id: c.cutover?.id ?? null, rollout_version: c.cutover?.version ?? null } as never }).eq("id", execId);
        if (c.decisionId) await db.from("routing_decisions").update({ dispatched_target_id: target.id, execution_policy_id: plan.policy.id, dispatch_evidence: { permit_id: rv.permitId, kind: target.kind, attempts, cost_known: costKnown } as never }).eq("id", c.decisionId);
        await db.from("ai_tasks").update({ fabric_reservation_closed: true }).eq("id", c.taskId);
        c.emit("EXECUTION_COMPLETED", { attempt: attempts, target: target.id, input_tokens: result.inputTokens, output_tokens: result.outputTokens, cost_usd: costKnown ? cost : null }, execId);
        return { ok: true, text: result.text, inputTokens: result.inputTokens, outputTokens: result.outputTokens, costUsd: cost, costKnown, modelId: model.id, modelName: model.name, providerId: model.provider_id, targetId: target.id, attempts, fallbackUsed: ti > 0, finishReason: result.finishReason };
      }
      const code = why === "timeout" ? "TIMEOUT" : why === "cancelled" ? "CANCELLED" : result.code;
      if (execId) await db.from("ai_executions").update({ status: code === "TIMEOUT" ? "TIMEOUT" : code === "CANCELLED" ? "CANCELLED" : "FAILED", error_code: code, completed_at: new Date().toISOString(), latency_ms: latency }).eq("id", execId);
      c.emit("PROVIDER_RESPONSE", { ok: false, status: result.status, code, target: target.id }, execId);
      last = { status: code === "TIMEOUT" ? 504 : result.status, code, message: code === "TIMEOUT" ? "The target did not respond in time." : result.message };
      const action = failureAction(code, !why && result.retryable);
      if (action === "stop") return stop(last);
      if (action === "next") break;
    }
  }
  return stop(last);
}
