// Background (shadow) test: a share of an agent's requests is also run on a candidate version,
// in parallel with the live call. The caller only ever sees the live answer; shadow output is stored
// for comparison in shadow_runs and never written to ai_tasks, so it stays off invoices and Economics.
import { runManagedAdapter, type GatewayMessage, type ReasoningEffort } from "./gateway-adapter.server";

type Db = any;
export type ShadowLive = { taskId: string; liveOutput: string; liveCost: number; liveLatency: number };

/** Starts the shadow call if this request is sampled. Returns a finisher that records the comparison. */
export async function startShadow(db: Db, p: {
  org: string; agentId: string; traceId: string; input: GatewayMessage[]; liveModel: string;
}): Promise<((live: ShadowLive) => Promise<void>) | null> {
  try {
    const { data: st } = await db.from("shadow_tests").select("id, version_id, sample_pct, accept_permit_id").eq("agent_id", p.agentId).eq("status", "ACTIVE").maybeSingle();
    if (!st) return null;
    if (st.accept_permit_id) {
      const { data: pm } = await db.from("accept_permits").select("revoked_at").eq("id", st.accept_permit_id).maybeSingle();
      if (!pm || pm.revoked_at) return null; // ACCEPT permit withdrawn: stop background testing
    }
    let h = 7; for (const ch of p.traceId) h = (h * 131 + ch.charCodeAt(0)) >>> 0;
    if (h % 100 >= st.sample_pct) return null;
    const { data: ok } = await db.rpc("claim_shadow_slot", { _id: st.id });
    if (!ok) return null;
    const { data: v } = await db.from("agent_versions").select("system_prompt, model_identifier, reasoning_effort").eq("id", st.version_id).maybeSingle();
    if (!v) return null;
    const modelId = v.model_identifier ?? p.liveModel;
    const { data: m } = await db.from("models").select("input_cost_per_unit, output_cost_per_unit").eq("organization_id", p.org).eq("model_identifier", modelId).limit(1).maybeSingle();
    const msgs = (v.system_prompt ? [{ role: "system", content: v.system_prompt }, ...p.input.filter((x) => x.role !== "system")] : p.input) as GatewayMessage[];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60_000);
    const t0 = Date.now();
    const run = runManagedAdapter(modelId, msgs, ctrl.signal, undefined, undefined, (v.reasoning_effort ?? "low") as ReasoningEffort)
      .then((r) => ({ r, ms: Date.now() - t0 }))
      .catch((e) => ({ r: { ok: false, code: "SHADOW_ERROR", message: String(e?.message ?? e) } as any, ms: Date.now() - t0 }))
      .finally(() => clearTimeout(timer));
    return async (live) => {
      try {
        const { r, ms } = await run;
        const cost = r.ok ? (r.inputTokens * Number(m?.input_cost_per_unit ?? 0) + r.outputTokens * Number(m?.output_cost_per_unit ?? 0)) / 1_000_000 : 0;
        await db.from("shadow_runs").insert({
          organization_id: p.org, shadow_test_id: st.id, task_id: live.taskId,
          live_output: live.liveOutput.slice(0, 8000), shadow_output: r.ok ? String(r.text).slice(0, 8000) : null,
          live_cost: live.liveCost, shadow_cost: cost, live_latency_ms: live.liveLatency, shadow_latency_ms: ms,
          shadow_failed: !r.ok, error: r.ok ? null : `${r.code}: ${r.message}`.slice(0, 500),
        });
      } catch (e) { console.error("shadow record failed", e); }
    };
  } catch (e) {
    console.error("shadow start failed", e);
    return null;
  }
}
