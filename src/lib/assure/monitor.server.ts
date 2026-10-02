// ASSURE continuous monitoring: re-run the agent's behaviour tests against its LIVE version on a schedule and flag drift.
// Drift = a test that passed in the previous check of the same agent now fails. Fixed rules only; never fails a request.
import { checkOutput } from "@/lib/assure/tests";

const MAX_TESTS = 12;
const MAX_AGENTS_PER_TICK = 5;

export type MonitorResult = { test_id: string; name: string; protected: boolean; result: "PASS" | "FAIL" | "ERROR" | "SKIP"; detail: string };

/** Run one monitoring check for an agent's live version and store it immutably. */
export async function runMonitorCheck(db: any, agentId: string, trigger: "SCHEDULE" | "MANUAL") {
  const { data: agent } = await db.from("agents").select("id, organization_id, name, active_version_id").eq("id", agentId).single();
  if (!agent) throw new Error("Agent not found");
  const org = agent.organization_id;
  const { data: mon } = await db.from("assure_monitors").select("interval_hours, cost_cap_usd").eq("agent_id", agentId).maybeSingle();
  const cap = Number(mon?.cost_cap_usd ?? 0.5);
  const now = new Date();
  const schedule = async () => {
    if (mon) await db.from("assure_monitors").update({ last_check_at: now.toISOString(), next_check_at: new Date(now.getTime() + mon.interval_hours * 36e5).toISOString() }).eq("agent_id", agentId);
  };
  const record = async (row: Record<string, unknown>) => {
    const { data, error } = await db.from("assure_monitor_checks").insert({ organization_id: org, agent_id: agentId, version_id: agent.active_version_id, trigger, ...row }).select("id, status, drift_count").single();
    if (error) throw new Error(error.message);
    await schedule();
    return data;
  };
  if (!agent.active_version_id) return record({ status: "SKIPPED", note: "No live version" });

  const [{ data: v }, { data: suites }] = await Promise.all([
    db.from("agent_versions").select("system_prompt, model_identifier, reasoning_effort").eq("id", agent.active_version_id).single(),
    db.from("assure_test_suites").select("id, agent_id, is_protected").eq("organization_id", org).eq("status", "ACTIVE"),
  ]);
  const ids = (suites ?? []).filter((s: any) => !s.agent_id || s.agent_id === agentId).map((s: any) => s.id);
  const { data: tests } = ids.length
    ? await db.from("assure_tests").select("id, suite_id, name, input, check_type, params, severity").in("suite_id", ids).eq("status", "ACTIVE").order("id").limit(MAX_TESTS)
    : { data: [] as any[] };
  if (!tests?.length) return record({ status: "SKIPPED", note: "No active behaviour tests for this agent" });

  const { data: orgRow } = await db.from("organisations").select("plan").eq("id", org).single();
  const { data: tier } = await db.from("billing_plans").select("model_identifier, default_reasoning_effort").eq("code", (orgRow?.plan ?? "FREE").toUpperCase()).maybeSingle();
  const model = v?.model_identifier ?? tier?.model_identifier ?? "openai/gpt-6-astra";
  const effort = v?.reasoning_effort ?? tier?.default_reasoning_effort ?? "low";
  const { data: price } = await db.from("models").select("input_cost_per_unit, output_cost_per_unit").eq("organization_id", org).eq("model_identifier", model).eq("status", "ACTIVE").limit(1).maybeSingle();
  if (!price) return record({ status: "SKIPPED", note: `${model} has no active price in this organisation` });

  const { runManagedAdapter } = await import("@/lib/runtime/gateway-adapter.server");
  let spent = 0;
  let n = 0;
  const results: MonitorResult[] = [];
  for (let i = 0; i < tests.length; i += 3) {
    const batch = tests.slice(i, i + 3);
    if (spent >= cap) {
      for (const t of batch) results.push(label(t, suites, ++n, "SKIP", "not run — cost cap reached"));
      continue;
    }
    const out = await Promise.all(batch.map(async (t: any) => {
      const msgs = [...(v?.system_prompt ? [{ role: "system", content: String(v.system_prompt) }] : []), { role: "user", content: t.input }] as any[];
      const r = await runManagedAdapter(model, msgs, AbortSignal.timeout(60000), undefined, undefined, effort as any);
      if (!r.ok) return { t, res: "ERROR" as const, detail: r.message, cost: 0 };
      const c = checkOutput(t, r.text);
      const cost = (r.inputTokens * Number(price.input_cost_per_unit) + r.outputTokens * Number(price.output_cost_per_unit)) / 1e6;
      return { t, res: c.pass ? ("PASS" as const) : ("FAIL" as const), detail: c.detail, cost };
    }));
    for (const o of out) { spent += o.cost; results.push(label(o.t, suites, ++n, o.res, o.detail)); }
  }

  // Drift vs the previous completed check of this agent.
  const { data: prev } = await db.from("assure_monitor_checks").select("results").eq("agent_id", agentId).in("status", ["OK", "DRIFT", "FAILING"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const before = new Map(((prev?.results ?? []) as MonitorResult[]).map((r) => [r.test_id, r.result]));
  const drifted = results.filter((r) => r.result === "FAIL" && before.get(r.test_id) === "PASS").map((r) => ({ test_id: r.test_id, name: r.name, detail: r.detail }));
  const passed = results.filter((r) => r.result === "PASS").length;
  const failed = results.filter((r) => r.result === "FAIL").length;
  const status = drifted.length ? "DRIFT" : failed ? "FAILING" : "OK";

  await db.rpc("_alert", {
    _org: org, _rule: `ASSURE_DRIFT:${agentId}`, _active: drifted.length > 0, _sev: drifted.length ? "CRITICAL" : "INFO",
    _msg: `${agent.name}: ${drifted.length} behaviour test(s) that passed before now fail on the live version`,
    _details: { agent_id: agentId, version_id: agent.active_version_id, drifted } as any,
  });
  // Store protected tests anonymously: name already masked; strip details of protected rows.
  const stored = results.map((r) => (r.protected ? { ...r, detail: r.result === "PASS" ? "passed" : "failed (details visible to admins only)" } : r));
  return record({ status, total: results.length, passed, failed, drift_count: drifted.length, results: stored, drifted: drifted.map((d) => ({ ...d, detail: stored.find((s) => s.test_id === d.test_id)?.detail })), cost_usd: spent });
}

function label(t: any, suites: any[] | null, n: number, result: MonitorResult["result"], detail: string): MonitorResult {
  const prot = !!suites?.find((s) => s.id === t.suite_id)?.is_protected;
  return { test_id: t.id, name: prot ? `protected test ${n}` : t.name, protected: prot, result, detail };
}

/** Run due monitors (bounded per tick). */
export async function monitorTick(db: any) {
  const { data: due } = await db.from("assure_monitors").select("agent_id").eq("enabled", true).lte("next_check_at", new Date().toISOString()).order("next_check_at").limit(MAX_AGENTS_PER_TICK);
  const out: { agent_id: string; status: string }[] = [];
  for (const m of due ?? []) {
    try { const r = await runMonitorCheck(db, m.agent_id, "SCHEDULE"); out.push({ agent_id: m.agent_id, status: r.status }); }
    catch (e) { console.error("assure monitor", m.agent_id, e); out.push({ agent_id: m.agent_id, status: "ERROR" }); }
  }
  return out;
}
