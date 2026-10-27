import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FabricCtx } from "./run.server";
import type { FabricPlan } from "./dispatch.server";
import type { Rollout } from "./cutover";
const mock = vi.hoisted(() => ({ policy: null as any, local: vi.fn(), managed: vi.fn(), revalidate: vi.fn(), targets: [] as any[] }));
vi.mock("./dispatch.server", () => ({ readPolicy: async () => mock.policy, dispatchCandidates: async () => mock.targets, prepareFabric: vi.fn(), revalidateDispatch: mock.revalidate }));
vi.mock("./shadow.server", () => ({ loadCandidateTargets: async () => mock.targets }));
vi.mock("./openai-adapter.server", () => ({ runLocalAdapter: mock.local }));
vi.mock("../runtime/gateway-adapter.server", () => ({ runManagedAdapter: mock.managed }));
vi.mock("./managed-safe.server", () => ({ runSafeManaged: mock.managed }));
import { runFabric } from "./run.server";
import { guardEstablishedPath, observeCutover, resolveCutover, recordCutover, evaluateCutover } from "./cutover.server";
const org = "00000000-0000-4000-8000-000000000001", app = "00000000-0000-4000-8000-000000000002", agent = "00000000-0000-4000-8000-000000000003";
const scope = { org, app, agent };
const rollout: Rollout = { id: org, organization_id: org, application_id: app, agent_id: agent, name: "Test", allowed_target_ids: ["local"], traffic_percent: 100, max_requests: 2, max_spend_usd: 1, window_hours: 24, min_samples: 20, max_failure_rate: .05, max_fallback_rate: .2, max_p95_latency_ms: 20000, max_avg_cost_usd: null, state: "CANARY", version: 1, requests_used: 0, spend_used_usd: 0, observation_started_at: null };
function dbFake({ admit = true, insertError = false, rows = [rollout] as Rollout[], readError = false, updateErrorTable = "", duplicate = false, reserveHook = () => {}, spend = true } = {}) {
  const writes: any[] = []; const rpc = vi.fn(async (name: string, data: any) => { if (name === "reserve_fabric_spend") reserveHook(); return { data: name === "fabric_valid_permit" ? "permit" : name === "fabric_cutover_reserve" ? admit : name === "reserve_fabric_spend" ? spend : true, error: null }; });
  const db: any = { rpc, from(table: string) {
    let op = "select";
    const q: any = { select: () => q, eq: () => q, single: () => q, update: (data: any) => { op = "update"; writes.push({ table, op, data }); return q; }, insert: (data: any) => { op = "insert"; writes.push({ table, op, data }); return q; }, then: (res: any) => res({ data: table === "fabric_rollouts" ? rows : op === "insert" ? { id: "execution" } : null, error: duplicate && op === "insert" ? { code: "23505" } : readError || (insertError && op === "insert") || (table === updateErrorTable && op === "update") ? new Error("unavailable") : null }) };
    return q;
  } };
  return { db, writes, rpc };
}
const target: any = { id: org, kind: "NODE" };
const plan: FabricPlan = { scope, targets: [target], required: ["text"], tokens: 3, version: { id: "version", model_identifier: "local-model" }, policy: { id: "policy", version: 1, max_output_tokens: 8, max_task_cost_usd: 1, mode: "LOCAL_ONLY", hybrid_safety: { version: 1, input_contract: "SUPPLIED_MESSAGES_ONLY", data_target_ids: [org], allow_external_transfer: false, max_attempts: 1, max_fallbacks: 0, deadline_ms: 5000 } } as any };
function ctx(db: any): FabricCtx {
  return { db, env: { EXECUTION_FABRIC_CUTOVER: "true", EXECUTION_FABRIC_DISPATCH: "true", EXECUTION_FABRIC_ALLOWLIST: JSON.stringify([scope]), EXECUTION_FABRIC_EGRESS_VERIFIED: "true", EXECUTION_FABRIC_APPROVED_ORIGINS: '["https://node.example.com"]' }, scope, taskId: "task", traceId: "trace", decisionId: "decision", version: plan.version, required: ["text"], mode: "sync", tools: false, input: [{ role: "user", content: "OK" }], maxRetries: 0, timeoutMs: 5000, effort: "low", signal: new AbortController().signal, emit: vi.fn(), isCancelled: async () => false, cutover: rollout };
}
beforeEach(() => {
  vi.clearAllMocks(); mock.policy = null; mock.targets = [];
  mock.revalidate.mockResolvedValue({ target, model: { id: "model", provider_id: "provider", name: "Local", model_identifier: "local-model", context_window: 4096 }, transport: { endpoint: "https://node.example.com/v1", endpoint_secret: "mock-only", input_rate_usd: 1, output_rate_usd: 2 }, permitId: "permit" });
  mock.local.mockResolvedValue({ ok: true, text: "OK", inputTokens: 2, outputTokens: 1, usageKnown: true, finishReason: "stop" });
});
describe("runtime cutover orchestration with mocked targets", () => {
  it("server flag off wins over caller-supplied properties", async () => { const { db } = dbFake(); expect((await resolveCutover(db, scope, "id", { ...({ cutover: "true" } as any) }, {})).arm).toBe("V2"); });
  it("another scope stays V2", async () => { const { db } = dbFake({ rows: [{ ...rollout, agent_id: app }] }); expect((await resolveCutover(db, scope, "id", { EXECUTION_FABRIC_CUTOVER: "true" }, {})).arm).toBe("V2"); });
  it("read failures cannot authorise traffic", async () => { const { db } = dbFake({ readError: true }); await expect(resolveCutover(db, scope, "id", {}, {})).rejects.toThrow("cutover unavailable"); });
  it("local-only requests cannot escape to V2", async () => { mock.policy = { mode: "LOCAL_ONLY" }; await expect(guardEstablishedPath(dbFake().db, scope)).rejects.toThrow("local only cutover required"); });
  it("other policy-bound requests cannot bypass target constraints", async () => { mock.policy = { mode: "LOCAL_PREFERRED" }; await expect(guardEstablishedPath(dbFake().db, scope)).rejects.toThrow("policy bound cutover required"); });
  it("unconfigured V2 remains available", async () => await expect(guardEstablishedPath(dbFake().db, scope)).resolves.toBeUndefined());
  it("policy-bound V2 cannot bypass the strict spending seam", async () => {
    mock.policy = { mode: "MANAGED_ONLY" }; mock.targets = [{ id: "managed", kind: "MANAGED", modelId: "model" }];
    mock.revalidate.mockResolvedValue({ model: { provider_id: "provider" } });
    await expect(guardEstablishedPath(dbFake().db, scope, { modelId: "model", providerId: "provider", version: plan.version, required: ["text"], tokens: 1, env: {}, fallbacks: 0, tools: false })).rejects.toThrow("policy bound cutover required");
  });
  it("legacy fallbacks cannot bypass independent policy proof", async () => {
    mock.policy = { mode: "LOCAL_PREFERRED" };
    await expect(guardEstablishedPath(dbFake().db, scope, { modelId: "model", providerId: "provider", version: plan.version, required: ["text"], tokens: 1, env: {}, fallbacks: 1, tools: false })).rejects.toThrow("policy bound cutover required");
  });
  it("shadow does not call adapters or consume permits", async () => { const { db, rpc, writes } = dbFake(); await observeCutover(db, scope, ["text"], 3); expect(mock.local).not.toHaveBeenCalled(); expect(mock.managed).not.toHaveBeenCalled(); expect(rpc).not.toHaveBeenCalled(); expect(writes).toEqual([]); });
  it("admitted request records one canonical attempt and actual cost", async () => { const { db, rpc, writes } = dbFake(); const result = await runFabric(ctx(db), plan); expect(result.ok).toBe(true); expect(mock.local).toHaveBeenCalledTimes(1); expect(rpc.mock.calls.map(c => c[0])).toContain("fabric_cutover_reserve"); expect(writes.filter(w => w.table === "ai_executions" && w.op === "insert")).toHaveLength(1); expect(writes.find(w => w.table === "ai_executions" && w.op === "update").data.actual_cost).toBe(.000004); });
  it("pause, cap or concurrent version change blocks before any adapter", async () => { const { db } = dbFake({ admit: false }); const out = await runFabric(ctx(db), plan); expect(out).toMatchObject({ ok: false, code: "CUTOVER_ADMISSION_REFUSED" }); expect(mock.local).not.toHaveBeenCalled(); });
  it("missing canonical execution record blocks sending", async () => { const { db } = dbFake({ insertError: true }); expect(await runFabric(ctx(db), plan)).toMatchObject({ ok: false, code: "EXECUTION_EVIDENCE_UNAVAILABLE" }); expect(mock.local).not.toHaveBeenCalled(); });
  it("turning off cutover blocks each new attempt", async () => { const { db } = dbFake(); const c = ctx(db); c.env["EXECUTION_FABRIC_CUTOVER"] = "false"; expect(await runFabric(c, plan)).toMatchObject({ ok: false, code: "CUTOVER_DISABLED" }); expect(mock.local).not.toHaveBeenCalled(); });
  it("uncertain failure never replays or falls back", async () => { mock.local.mockResolvedValue({ ok: false, code: "DISPATCH_OUTCOME_UNCERTAIN", status: 502, message: "unknown", retryable: false }); const { db } = dbFake(); expect(await runFabric(ctx(db), { ...plan, targets: [target, { ...target, id: "other" }] })).toMatchObject({ ok: false, code: "DISPATCH_OUTCOME_UNCERTAIN", attempts: 1 }); expect(mock.local).toHaveBeenCalledTimes(1); });
  it("unknown usage refuses completion rather than verified zero", async () => { mock.local.mockResolvedValue({ ok: true, text: "OK", inputTokens: 0, outputTokens: 0, usageKnown: false, finishReason: "stop" }); const { db, writes } = dbFake(); expect(await runFabric(ctx(db), plan)).toMatchObject({ ok: false, code: "DISPATCH_OUTCOME_UNCERTAIN" }); expect(writes.find(w => w.table === "ai_executions" && w.op === "update").data.dispatch_evidence.cost_known).toBe(false); });
  it("decision snapshots retain rollout version and shadow arm", async () => { const { db, writes } = dbFake(); await recordCutover(db, "task", "decision", { rollout, arm: "SHADOW", bucket: 3, comparisonKey: "fingerprint" }); expect(writes[0].data.fabric_rollout_snapshot.version).toBe(1); expect(writes[1].data.cutover_arm).toBe("SHADOW"); });
  it("safety checks use database evaluation after refusal", async () => { const { db, rpc } = dbFake(); await evaluateCutover(db, { rollout, arm: "REFUSED", bucket: 0, comparisonKey: "x" }); expect(rpc).toHaveBeenCalledWith("fabric_rollout_evaluate", { _id: rollout.id }); });
  it("deadline consumed during spend admission prevents sending", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    try { const { db } = dbFake({ reserveHook: () => clock.mockReturnValue(7000) }); expect(await runFabric(ctx(db), plan)).toMatchObject({ ok: false, code: "DEADLINE_EXCEEDED" }); expect(mock.local).not.toHaveBeenCalled(); } finally { clock.mockRestore(); }
  });
  it("cancellation after reservation prevents sending", async () => {
    const ctrl = new AbortController(); const { db } = dbFake({ reserveHook: () => ctrl.abort() }); const c = ctx(db); c.signal = ctrl.signal;
    expect(await runFabric(c, plan)).toMatchObject({ ok: false, code: "CANCELLED_BEFORE_DISPATCH" }); expect(mock.local).not.toHaveBeenCalled();
  });
  it("policy withdrawal at final revalidation prevents sending", async () => {
    const initial = await mock.revalidate(); mock.revalidate.mockResolvedValueOnce(initial).mockRejectedValueOnce(new Error("policy unavailable")); const { db } = dbFake();
    expect(await runFabric(ctx(db), plan)).toMatchObject({ ok: false, code: "REVALIDATION_FAILED" }); expect(mock.local).not.toHaveBeenCalled();
  });
  it("unavailable cancellation state fails closed before admission", async () => { const { db, rpc } = dbFake(); const c = ctx(db); c.isCancelled = async () => { throw new Error("unavailable"); }; expect(await runFabric(c, plan)).toMatchObject({ code: "TASK_STATE_UNAVAILABLE" }); expect(mock.local).not.toHaveBeenCalled(); expect(rpc).not.toHaveBeenCalled(); });
  it("unknown managed prices do not consume cutover admission", async () => {
    mock.revalidate.mockResolvedValue({ target: { ...target, kind: "MANAGED" }, model: { id: "m", context_window: 4096, input_cost_per_unit: null, output_cost_per_unit: null }, transport: null, permitId: "permit" });
    const { db, rpc } = dbFake(); const p = { ...plan, policy: { ...plan.policy, mode: "MANAGED_ONLY" as const, hybrid_safety: { ...plan.policy.hybrid_safety, allow_external_transfer: true } } } as FabricPlan;
    expect(await runFabric(ctx(db), p)).toMatchObject({ ok: false, code: "PRICING_REQUIRED" }); expect(rpc.mock.calls.map(c => c[0])).not.toContain("fabric_cutover_reserve"); expect(mock.managed).not.toHaveBeenCalled();
  });
  it("spend refusal prevents any remote call", async () => { const { db } = dbFake({ spend: false }); expect(await runFabric(ctx(db), plan)).toMatchObject({ code: "SPEND_LIMIT_REACHED" }); expect(mock.local).not.toHaveBeenCalled(); });
  it("duplicate canonical claim never sends or closes another worker's task", async () => { const { db, writes } = dbFake({ duplicate: true }); expect(await runFabric(ctx(db), plan)).toMatchObject({ code: "EXECUTION_ALREADY_CLAIMED" }); expect(mock.local).not.toHaveBeenCalled(); expect(writes.filter(w => w.data.fabric_reservation_closed)).toHaveLength(0); });
  it.each(["ai_executions", "routing_decisions"])("post-send %s persistence failure never repeats the call", async table => { const { db } = dbFake({ updateErrorTable: table }); expect(await runFabric(ctx(db), plan)).toMatchObject({ code: "RECONCILIATION_REQUIRED" }); expect(mock.local).toHaveBeenCalledTimes(1); });
  it.each(["LOCAL_RATE_LIMITED", "LOCAL_RESPONSE_INVALID", "LOCAL_TIMEOUT_OR_CANCELLED", "UNKNOWN"])("%s stops after one call even with retry hints", async code => { mock.local.mockResolvedValue({ ok: false, status: 502, code, retryable: true }); const { db, writes } = dbFake(); expect(await runFabric({ ...ctx(db), maxRetries: 3 }, { ...plan, targets: [target, target] })).toMatchObject({ ok: false, attempts: 1 }); expect(mock.local).toHaveBeenCalledTimes(1); expect(writes.find(w => w.table === "ai_executions" && w.op === "update").data.dispatch_evidence.completion).toBe("UNKNOWN"); });
});