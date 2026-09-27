// Background (shadow) test: a share of an agent's requests is also run on a candidate version.
// The caller only ever sees the live answer; shadow output is stored for comparison and never
// written to ai_tasks, so it stays off invoices and Economics.
import { runManagedAdapter, type GatewayMessage, type ReasoningEffort } from "./gateway-adapter.server";

type Db = any;

export async function runShadow(db: Db, p: {
  org: string; agentId: string; traceId: string; taskId: string; input: GatewayMessage[];
  liveModel: string; liveOutput: string; liveCost: number; liveLatency: number;
}) {
  try {
    const { data: st } = await db.from("shadow_tests").select("id, version_id, sample_pct").eq("agent_id", p.agentId).eq("status", "ACTIVE").maybeSingle();
    if (!st) return;
    let h = 7; for (const ch of p.traceId) h = (h * 131 + ch.charCodeAt(0)) >>> 0;
    if (h % 100 >= st.sample_pct) return;
    const { data: ok } = await db.rpc("claim_shadow_slot", { _id: st.id });
    if (!ok) return;
    const { data: v } = await db.from("agent_versions").select("system_prompt, model_identifier, reasoning_effort").eq("id", st.version_id).maybeSingle();
    if (!v) return;
    const modelId = v.model_identifier ?? p.liveModel;
    const { data: m } = await db.from("models").select("input_cost_per_unit, output_cost_per_unit").eq("organization_id", p.org).eq("model_identifier", modelId).limit(1).maybeSingle();
    const msgs = (v.system_prompt ? [{ role: "system", content: v.system_prompt }, ...p.input.filter((x) => x.role !== "system")] : p.input) as GatewayMessage[];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60_000);
    const t0 = Date.now();
    const r = await runManagedAdapter(modelId, msgs, ctrl.signal, undefined, undefined, (v.reasoning_effort ?? "low") as ReasoningEffort);
    clearTimeout(timer);
    const cost = r.ok ? (r.inputTokens * Number(m?.input_cost_per_unit ?? 0) + r.outputTokens * Number(m?.output_cost_per_unit ?? 0)) / 1_000_000 : 0;
    await db.from("shadow_runs").insert({
      organization_id: p.org, shadow_test_id: st.id, task_id: p.taskId,
      live_output: p.liveOutput.slice(0, 8000), shadow_output: r.ok ? r.text.slice(0, 8000) : null,
      live_cost: p.liveCost, shadow_cost: cost, live_latency_ms: p.liveLatency, shadow_latency_ms: Date.now() - t0,
      shadow_failed: !r.ok, error: r.ok ? null : `${r.code}: ${r.message}`.slice(0, 500),
    });
  } catch (e) {
    console.error("shadow run failed", e);
  }
}
