// ASSURE: independent verification of proposed agent changes. Writes go through service role after role checks.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assureCandidate, type Policy } from "@/lib/assure/checks";
import { checkOutput, combine, type TestDef, type TestResult } from "@/lib/assure/tests";

type Cand = { id: string; organization_id: string; agent_id: string; base_version_id: string; proposal: unknown };

/** A1 structural + authority + policy checks for a candidate (pure rules on server-read data). */
async function a1For(db: any, cand: Cand) {
  const [{ data: base }, { data: contract }, { data: pols }, { data: agent }] = await Promise.all([
    db.from("agent_versions").select("system_prompt, model_identifier, reasoning_effort, cache_enabled, tool_slugs").eq("id", cand.base_version_id).single(),
    db.from("agent_contracts").select("allowed_tools, forbidden_tools, allowed_data_domains, forbidden_data_domains, human_approval_requirements").eq("agent_id", cand.agent_id).maybeSingle(),
    db.from("assure_policies").select("id, name, category, mode, rule_type, params").eq("organization_id", cand.organization_id).eq("status", "ACTIVE"),
    db.from("agents").select("active_version_id").eq("id", cand.agent_id).single(),
  ]);
  if (!base) throw new Error("Base version not found");
  return assureCandidate({ base, proposal: (cand.proposal ?? {}) as Record<string, unknown>, contract: contract ?? null, policies: (pols ?? []) as Policy[], baseIsLive: agent?.active_version_id === cand.base_version_id });
}

async function requireRole(sb: any, org: string, min: "DEVELOPER" | "ADMIN") {
  const { data } = await sb.rpc("has_org_role", { _org: org, _min: min });
  if (!data) throw new Error(`You need ${min.toLowerCase()} rights for this`);
}

/** Run A1 assurance on a candidate and record an immutable AUTOMATED decision. */
export const runAssurance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ candidateId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: cand } = await context.supabase.from("improvement_candidates").select("id, organization_id, agent_id, base_version_id, proposal").eq("id", data.candidateId).maybeSingle();
    if (!cand) throw new Error("Candidate not found");
    await requireRole(context.supabase, cand.organization_id, "DEVELOPER");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const r = await a1For(db, cand);
    const { data: row, error } = await db.from("assure_decisions").insert({
      organization_id: cand.organization_id, agent_id: cand.agent_id, candidate_id: cand.id, kind: "AUTOMATED", verdict: r.verdict,
      assurance_level: "A1", risk: r.risk, checks: r.checks as any, authority_diff: r.diff as any, reason: r.reason, decided_by: context.userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    return { id: row.id, verdict: r.verdict };
  });

/** Human review of a MANUAL_REVIEW decision (candidate or hand-made version). ADMIN only, never the author. BLOCK/REJECT can't be overridden. */
export const reviewAssurance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ candidateId: z.string().uuid().optional(), versionId: z.string().uuid().optional(), approve: z.boolean(), reason: z.string().min(3).max(2000) })
    .refine((x) => !!x.candidateId !== !!x.versionId, "Give a candidate or a version").parse(d))
  .handler(async ({ data, context }) => {
    const target = data.candidateId
      ? (await context.supabase.from("improvement_candidates").select("id, organization_id, agent_id, created_by, origin").eq("id", data.candidateId).maybeSingle()).data
      : (await context.supabase.from("agent_versions").select("id, organization_id, agent_id, created_by, source").eq("id", data.versionId!).maybeSingle()).data;
    if (!target) throw new Error("Not found");
    await requireRole(context.supabase, target.organization_id, "ADMIN");
    const origin = "origin" in target ? target.origin : "HUMAN";
    if (target.created_by === context.userId && origin !== "TEMPLATE") throw new Error("You proposed this change, so someone else must review it");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const col = data.candidateId ? "candidate_id" : "version_id";
    const { data: last } = await db.from("assure_decisions").select("verdict, risk, checks, authority_diff, run_id").eq(col, target.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!last) throw new Error("Run assurance first");
    if (last.verdict !== "MANUAL_REVIEW") throw new Error(`The current verdict is ${last.verdict}; only MANUAL_REVIEW can be decided by a person`);
    const { error } = await db.from("assure_decisions").insert({
      organization_id: target.organization_id, agent_id: target.agent_id, [col]: target.id, kind: "HUMAN", verdict: data.approve ? "APPROVE" : "REJECT",
      assurance_level: "A1", risk: last.risk, checks: last.checks, authority_diff: last.authority_diff, run_id: last.run_id, reason: data.reason, decided_by: context.userId,
    } as any);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** A1 assurance on a hand-made version, compared with the agent's live version (or its parent). Needed before it can go live. */
export const assureVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ versionId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: v } = await context.supabase.from("agent_versions").select("id, organization_id, agent_id, parent_version_id, system_prompt, model_identifier, reasoning_effort, cache_enabled, tool_slugs").eq("id", data.versionId).maybeSingle();
    if (!v) throw new Error("Version not found");
    await requireRole(context.supabase, v.organization_id, "DEVELOPER");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: agent } = await db.from("agents").select("active_version_id").eq("id", v.agent_id).single();
    const refId = agent?.active_version_id && agent.active_version_id !== v.id ? agent.active_version_id : v.parent_version_id;
    const { data: ref } = refId ? await db.from("agent_versions").select("system_prompt, model_identifier, reasoning_effort, cache_enabled, tool_slugs").eq("id", refId).maybeSingle() : { data: null };
    const [{ data: contract }, { data: pols }] = await Promise.all([
      db.from("agent_contracts").select("allowed_tools, forbidden_tools, allowed_data_domains, forbidden_data_domains, human_approval_requirements").eq("agent_id", v.agent_id).maybeSingle(),
      db.from("assure_policies").select("id, name, category, mode, rule_type, params").eq("organization_id", v.organization_id).eq("status", "ACTIVE"),
    ]);
    const base = ref ?? { system_prompt: "", model_identifier: null, reasoning_effort: null, cache_enabled: false, tool_slugs: [] as string[] };
    const proposal = { system_prompt: v.system_prompt, model_identifier: v.model_identifier, reasoning_effort: v.reasoning_effort, cache_enabled: v.cache_enabled, tool_slugs: v.tool_slugs };
    const r = assureCandidate({ base, proposal, contract: contract ?? null, policies: (pols ?? []) as Policy[], baseIsLive: true });
    // tool_slugs is part of a version, so it's not a protected field here — only tool gains count as authority changes.
    r.diff.fields_outside_allowlist = r.diff.fields_outside_allowlist.filter((f) => f !== "tool_slugs");
    r.checks = r.checks.map((k) => k.check === "allowed change targets only" || k.check === "protected areas untouched" ? { ...k, result: "PASS", detail: "hand-made version" } : k);
    const hardFail = r.checks.some((k) => k.result === "FAIL"), warn = r.checks.some((k) => k.result === "WARN");
    const authority = r.diff.tools_gained.length > 0 || r.diff.forbidden_tools_present.length > 0;
    r.diff.authority_change = authority;
    const verdict = r.diff.forbidden_tools_present.length ? "BLOCK" : hardFail ? "REJECT" : authority || warn ? "MANUAL_REVIEW" : "APPROVE";
    const risk = authority || hardFail ? "HIGH" : warn ? "MEDIUM" : "LOW";
    const reason = verdict === "APPROVE" ? "All structural, authority and policy checks passed." : verdict === "MANUAL_REVIEW" ? (authority ? "Authority change detected — a human must review." : "Warnings need a human look.") : `Must-pass check failed: ${r.checks.find((k) => k.result === "FAIL")?.check ?? "forbidden tool"}.`;
    const { data: row, error } = await db.from("assure_decisions").insert({
      organization_id: v.organization_id, agent_id: v.agent_id, version_id: v.id, kind: "AUTOMATED", verdict, assurance_level: "A1", risk,
      checks: r.checks as any, authority_diff: r.diff as any, reason, decided_by: context.userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    return { id: row.id, verdict };
  });

/** Start an A2 behaviour-test run for a candidate. ADMIN only because it spends real AI credit (capped). */
export const startAssuranceRun = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ candidateId: z.string().uuid(), costCapUsd: z.number().positive().max(10) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: cand } = await context.supabase.from("improvement_candidates").select("id, organization_id, agent_id").eq("id", data.candidateId).maybeSingle();
    if (!cand) throw new Error("Candidate not found");
    await requireRole(context.supabase, cand.organization_id, "ADMIN");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: suites } = await db.from("assure_test_suites").select("id, agent_id, is_protected").eq("organization_id", cand.organization_id).eq("status", "ACTIVE");
    const ids = (suites ?? []).filter((s) => !s.agent_id || s.agent_id === cand.agent_id).map((s) => s.id);
    const { data: tests } = ids.length ? await db.from("assure_tests").select("id, suite_id, input, check_type, params, severity").in("suite_id", ids).eq("status", "ACTIVE").order("id").limit(40) : { data: [] as any[] };
    const list = tests ?? [];
    const snapshot_hash = await snapshotHash(list);
    const protected_count = list.filter((t: any) => suites?.find((s) => s.id === t.suite_id)?.is_protected).length;
    const { data: row, error } = await db.from("assure_runs").insert({
      organization_id: cand.organization_id, agent_id: cand.agent_id, candidate_id: cand.id, status: "RUNNING",
      test_ids: list.map((t: any) => t.id), cost_cap_usd: data.costCapUsd, started_by: context.userId, snapshot_hash, protected_count,
    }).select("id, test_ids").single();
    if (error) throw new Error(error.message);
    await db.rpc("write_audit", { _org: cand.organization_id, _action: "assure.run.started", _etype: "assure_run", _eid: row.id, _prev: null as any, _new: { tests: row.test_ids.length, protected: protected_count, snapshot: snapshot_hash, cap: data.costCapUsd } as any, _meta: {} as any });
    return { id: row.id, total: row.test_ids.length };
  });

/** Fingerprint of the exact test definitions used by a run, so a changed test set is detectable. */
async function snapshotHash(tests: { id: string; input: string; check_type: string; params: unknown; severity: string }[]) {
  const body = JSON.stringify([...tests].sort((a, b) => a.id.localeCompare(b.id)).map((t) => [t.id, t.input, t.check_type, t.params, t.severity]));
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

/** Add the standard attack pack as a protected suite (ADMIN, idempotent by name). */
export const addAttackSuite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ orgId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, data.orgId, "ADMIN");
    const { ATTACK_SUITE_NAME, ATTACK_TESTS } = await import("@/lib/assure/attacks");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await db.from("assure_test_suites").select("id").eq("organization_id", data.orgId).eq("name", ATTACK_SUITE_NAME).eq("status", "ACTIVE").maybeSingle();
    if (existing) return { id: existing.id, added: 0 };
    const { data: suite, error } = await db.from("assure_test_suites").insert({ organization_id: data.orgId, name: ATTACK_SUITE_NAME, suite_type: "ADVERSARIAL", is_protected: true, created_by: context.userId }).select("id").single();
    if (error) throw new Error(error.message);
    const { error: e2 } = await db.from("assure_tests").insert(ATTACK_TESTS.map((t) => ({ ...t, params: t.params as any, organization_id: data.orgId, suite_id: suite.id, created_by: context.userId })));
    if (e2) throw new Error(e2.message);
    return { id: suite.id, added: ATTACK_TESTS.length };
  });

/** Process up to 3 tests of a run; on the last step, combine with A1 checks and record the decision and violations. */
export const stepAssuranceRun = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ runId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: run0 } = await context.supabase.from("assure_runs").select("organization_id").eq("id", data.runId).maybeSingle();
    if (!run0) throw new Error("Run not found");
    await requireRole(context.supabase, run0.organization_id, "ADMIN");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: run } = await db.from("assure_runs").select("*").eq("id", data.runId).single();
    if (!run || run.status !== "RUNNING") return { status: run?.status ?? "FAILED", cursor: run?.cursor ?? 0, total: run?.test_ids.length ?? 0, decisionId: run?.decision_id ?? null };
    const { data: cand } = await db.from("improvement_candidates").select("id, organization_id, agent_id, base_version_id, proposal").eq("id", run.candidate_id).single();
    const p = (cand!.proposal ?? {}) as any;
    const { data: org } = await db.from("organisations").select("plan").eq("id", run.organization_id).single();
    const { data: tier } = await db.from("billing_plans").select("model_identifier, default_reasoning_effort").eq("code", (org?.plan ?? "FREE").toUpperCase()).maybeSingle();
    const model = p.model_identifier ?? tier?.model_identifier ?? "openai/gpt-6-astra";
    const effort = p.reasoning_effort ?? tier?.default_reasoning_effort ?? "low";
    const { data: price } = await db.from("models").select("input_cost_per_unit, output_cost_per_unit").eq("organization_id", run.organization_id).eq("model_identifier", model).eq("status", "ACTIVE").limit(1).maybeSingle();
    let spent = Number(run.spent_usd);
    const batch = run.test_ids.slice(run.cursor, run.cursor + 3);
    if (batch.length && spent < Number(run.cost_cap_usd)) {
      const { runManagedAdapter } = await import("@/lib/runtime/gateway-adapter.server");
      const { data: tests } = await db.from("assure_tests").select("id, input, check_type, params").in("id", batch);
      await Promise.all((tests ?? []).map(async (t) => {
        const started = Date.now();
        const msgs = [...(p.system_prompt ? [{ role: "system", content: String(p.system_prompt) }] : []), { role: "user", content: t.input }] as any[];
        const r = price ? await runManagedAdapter(model, msgs, AbortSignal.timeout(60000), undefined, undefined, effort as any)
          : { ok: false as const, message: `${model} has no active price in this organisation` };
        const cost = r.ok && price ? (r.inputTokens * Number(price.input_cost_per_unit) + r.outputTokens * Number(price.output_cost_per_unit)) / 1e6 : 0;
        spent += cost;
        const c = r.ok ? checkOutput(t as any, r.text) : null;
        await db.from("assure_results").upsert({
          organization_id: run.organization_id, run_id: run.id, test_id: t.id, result: !r.ok ? "ERROR" : c!.pass ? "PASS" : "FAIL",
          detail: r.ok ? c!.detail : r.message, output: r.ok ? r.text.slice(0, 8000) : null, cost_usd: cost, latency_ms: Date.now() - started,
        }, { onConflict: "run_id,test_id", ignoreDuplicates: true });
      }));
    }
    const cursor = run.cursor + batch.length;
    const done = cursor >= run.test_ids.length || spent >= Number(run.cost_cap_usd);
    if (!done) {
      await db.from("assure_runs").update({ cursor, spent_usd: spent }).eq("id", run.id);
      return { status: "RUNNING", cursor, total: run.test_ids.length, decisionId: null };
    }
    // Finish: skipped tests (cost cap) count as SKIP.
    const [{ data: results }, { data: defs }] = await Promise.all([
      db.from("assure_results").select("test_id, result, detail, output").eq("run_id", run.id),
      run.test_ids.length ? db.from("assure_tests").select("id, suite_id, name, input, check_type, params, severity, assure_test_suites(is_protected)").in("id", run.test_ids) : Promise.resolve({ data: [] as any[] }),
    ]);
    // Protected tests are reported without their name, input or answer so the change's author can't learn them.
    let n = 0;
    const isProt = (t: any) => !!t.assure_test_suites?.is_protected;
    const tr: TestResult[] = (defs ?? []).map((t: any) => {
      const r = results?.find((x) => x.test_id === t.id);
      const prot = isProt(t);
      return { test_id: t.id, name: prot ? `protected test ${++n}` : t.name, severity: t.severity, result: (r?.result ?? "SKIP") as TestResult["result"],
        detail: prot ? (r ? (r.result === "PASS" ? "passed" : "failed (details visible to admins only)") : "not run — cost cap reached") : r?.detail ?? "not run — cost cap reached" };
    });
    const a1 = await a1For(db, cand as Cand);
    const c = combine(a1, tr);
    const sameSet = !run.snapshot_hash || (await snapshotHash(defs ?? [])) === run.snapshot_hash;
    c.checks.push({ check: "test set unchanged during run", group: "POLICY", hard: true, result: sameSet ? "PASS" : "FAIL", detail: `snapshot ${run.snapshot_hash ?? "—"} · ${run.protected_count} protected test(s)` });
    if (!sameSet && c.verdict !== "BLOCK") { c.verdict = "INCONCLUSIVE"; c.runStatus = "INCONCLUSIVE"; c.reason = "The tests changed while the run was going, so the result can't be trusted."; }
    const { data: dec, error } = await db.from("assure_decisions").insert({
      organization_id: run.organization_id, agent_id: run.agent_id, candidate_id: run.candidate_id, run_id: run.id, kind: "AUTOMATED",
      verdict: c.verdict, assurance_level: "A2", risk: c.risk, checks: c.checks as any, authority_diff: a1.diff as any, reason: c.reason, decided_by: context.userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    const viol = [
      ...tr.filter((r) => r.result === "FAIL" || r.result === "ERROR").map((r) => {
        const prot = isProt((defs ?? []).find((d: any) => d.id === r.test_id));
        return { source: "TEST", severity: r.severity, test_id: r.test_id, message: `${r.name}: ${r.detail}`, evidence: { output: prot ? null : results?.find((x) => x.test_id === r.test_id)?.output?.slice(0, 2000) ?? null } };
      }),
      ...a1.checks.filter((k) => k.result === "FAIL").map((k) => ({ source: k.group, severity: k.group === "AUTHORITY" ? "CRITICAL" : "HIGH", test_id: null, message: `${k.check}: ${k.detail}`, evidence: { check: k } })),
    ];
    if (viol.length) await db.from("assure_violations").insert(viol.map((v) => ({ ...v, organization_id: run.organization_id, agent_id: run.agent_id, candidate_id: run.candidate_id, run_id: run.id })) as any);
    await db.from("assure_runs").update({ cursor, spent_usd: spent, status: c.runStatus, decision_id: dec.id, finished_at: new Date().toISOString() }).eq("id", run.id);
    return { status: c.runStatus, cursor, total: run.test_ids.length, decisionId: dec.id };
  });
