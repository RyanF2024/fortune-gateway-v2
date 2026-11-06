// Improve step 3: candidates, screening and replay experiments. Writes use service role only after role checks.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { screenCandidate } from "@/lib/improve/screen";
import { assertEliAdvisoryBoundary } from "@/lib/eli/evidence";

const ProposalSchema = z.object({
  system_prompt: z.string().max(20000),
  model_identifier: z.string().max(200).nullable(),
  reasoning_effort: z.string().max(20).nullable(),
  cache_enabled: z.boolean(),
}).passthrough();

async function managedModels(db: any, org: string) {
  const { data: prov } = await db.from("providers").select("id").eq("organisation_id", org).eq("slug", "lovable-ai");
  const ids = (prov ?? []).map((p: any) => p.id);
  if (!ids.length) return [] as { model_identifier: string; input_cost_per_unit: number; output_cost_per_unit: number }[];
  const { data } = await db.from("models").select("model_identifier, input_cost_per_unit, output_cost_per_unit").eq("organization_id", org).eq("status", "ACTIVE").in("provider_id", ids);
  return (data ?? []) as { model_identifier: string; input_cost_per_unit: number; output_cost_per_unit: number }[];
}

async function requireRole(sb: any, org: string, min: "DEVELOPER" | "ADMIN") {
  const { data } = await sb.rpc("has_org_role", { _org: org, _min: min });
  if (!data) throw new Error(`You need ${min.toLowerCase()} rights for this`);
}

export const createCandidate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({
    baseVersionId: z.string().uuid(), title: z.string().min(1).max(200), rationale: z.string().max(4000),
    diagnosisRule: z.string().max(60).nullable(), origin: z.enum(["TEMPLATE", "HUMAN", "AI"]), proposal: ProposalSchema,
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: base } = await context.supabase.from("agent_versions").select("id, organization_id, agent_id, system_prompt, model_identifier, reasoning_effort, cache_enabled, tool_slugs").eq("id", data.baseVersionId).maybeSingle();
    if (!base) throw new Error("Base version not found");
    await requireRole(context.supabase, base.organization_id, "DEVELOPER");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const models = await managedModels(supabaseAdmin, base.organization_id);
    const screening = screenCandidate(data.proposal, base as any, models.map((m) => m.model_identifier));
    const { data: row, error } = await supabaseAdmin.from("improvement_candidates").insert({
      organization_id: base.organization_id, agent_id: base.agent_id, base_version_id: base.id, title: data.title,
      rationale: data.rationale, diagnosis_rule: data.diagnosisRule, origin: data.origin, proposal: data.proposal as any,
      status: screening.pass ? "SCREEN_PASSED" : "SCREEN_FAILED", screening: screening as any, created_by: context.userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    await supabaseAdmin.rpc("write_audit", { _org: base.organization_id, _action: "improve.candidate.created", _etype: "improvement_candidate", _eid: row.id, _prev: null as any, _new: { title: data.title, origin: data.origin, pass: screening.pass } as any, _meta: {} as any });
    return { id: row.id, screening };
  });

/** AI drafts a prompt rewrite only. It is always labelled AI-proposed and still goes through screening and replay. */
export const draftPromptWithAi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ baseVersionId: z.string().uuid(), problem: z.string().max(2000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: base } = await context.supabase.from("agent_versions").select("organization_id, system_prompt").eq("id", data.baseVersionId).maybeSingle();
    if (!base) throw new Error("Base version not found");
    await requireRole(context.supabase, base.organization_id, "DEVELOPER");
    const { runManagedAdapter } = await import("@/lib/runtime/gateway-adapter.server");
    const r = await runManagedAdapter("openai/gpt-6-astra", [
      { role: "system", content: "You rewrite AI agent instruction prompts. Return only the rewritten prompt text, no commentary, under 600 words. Keep every rule, constraint and safety instruction from the original." },
      { role: "user", content: `Problem observed:\n${data.problem || "(none given — make it clearer and more concise)"}\n\nCurrent instruction prompt:\n${base.system_prompt || "(empty)"}` },
    ], AbortSignal.timeout(90000));
    if (!r.ok) throw new Error(r.message);
    return { prompt: r.text.trim().slice(0, 20000) };
  });

export const startExperiment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ candidateId: z.string().uuid(), sampleSize: z.number().int().min(1).max(20), costCapUsd: z.number().positive().max(25) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: c } = await context.supabase.from("improvement_candidates").select("id, organization_id, agent_id, base_version_id, status, eli_metadata").eq("id", data.candidateId).maybeSingle();
    if (!c) throw new Error("Candidate not found");
    assertEliAdvisoryBoundary(c.eli_metadata);
    await requireRole(context.supabase, c.organization_id, "ADMIN");
    if (c.status === "SCREEN_FAILED") throw new Error("This candidate failed screening and can't be tested");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Build 11: sample only runs recorded against the exact baseline version, so the comparison is like-for-like.
    const { data: src } = await supabaseAdmin.from("ai_tasks").select("id").eq("organization_id", c.organization_id).eq("agent_id", c.agent_id)
      .eq("metadata->>agent_version_id", c.base_version_id)
      .eq("status", "COMPLETED").not("output", "is", null).order("created_at", { ascending: false }).limit(data.sampleSize);
    const ids = (src ?? []).map((t) => t.id);
    if (!ids.length) throw new Error("No completed runs are recorded against this exact baseline version, so there is no fair sample to replay");
    const { data: ex, error } = await supabaseAdmin.from("replay_experiments").insert({
      organization_id: c.organization_id, candidate_id: c.id, agent_id: c.agent_id, base_version_id: c.base_version_id,
      source_task_ids: ids, cost_cap_usd: data.costCapUsd, created_by: context.userId, sample_scope: "EXACT_BASELINE_VERSION",
    }).select("id").single();
    if (error) throw new Error(error.message);
    await supabaseAdmin.rpc("write_audit", { _org: c.organization_id, _action: "improve.experiment.started", _etype: "replay_experiment", _eid: ex.id, _prev: null as any, _new: { items: ids.length, cap: data.costCapUsd } as any, _meta: {} as any });
    return { id: ex.id, items: ids.length };
  });

/** Processes the next 2 replay items (baseline + candidate on identical inputs). Resumable; the client calls it until done. */
export const runExperimentStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ experimentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: exv } = await context.supabase.from("replay_experiments").select("organization_id").eq("id", data.experimentId).maybeSingle();
    if (!exv) throw new Error("Experiment not found");
    await requireRole(context.supabase, exv.organization_id, "ADMIN");
    const { data: linked, error: linkedError } = await context.supabase.from("replay_experiments").select("candidate_id").eq("id", data.experimentId).single();
    if (linkedError || !linked) throw new Error("Experiment candidate unavailable");
    const { data: guarded, error: guardedError } = await context.supabase.from("improvement_candidates").select("eli_metadata").eq("id", linked.candidate_id).single();
    if (guardedError || !guarded) throw new Error("Experiment candidate unavailable");
    assertEliAdvisoryBoundary(guarded.eli_metadata);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { runManagedAdapter } = await import("@/lib/runtime/gateway-adapter.server");
    const { data: ex } = await db.from("replay_experiments").select("*").eq("id", data.experimentId).single();
    if (!ex || ex.status !== "RUNNING") return { status: ex?.status ?? "FAILED", cursor: ex?.cursor ?? 0, total: ex?.source_task_ids.length ?? 0 };
    const [{ data: base }, { data: cand }, { data: org }] = await Promise.all([
      db.from("agent_versions").select("system_prompt, model_identifier, reasoning_effort").eq("id", ex.base_version_id).single(),
      db.from("improvement_candidates").select("proposal").eq("id", ex.candidate_id).single(),
      db.from("organisations").select("plan").eq("id", ex.organization_id).single(),
    ]);
    const { data: tier } = await db.from("billing_plans").select("model_identifier, default_reasoning_effort").eq("code", (org?.plan ?? "FREE").toUpperCase()).maybeSingle();
    const models = await managedModels(db, ex.organization_id);
    const p = cand!.proposal as any;
    const arms = {
      BASELINE: { prompt: base!.system_prompt, model: base!.model_identifier ?? tier?.model_identifier ?? "openai/gpt-6-astra", effort: base!.reasoning_effort ?? tier?.default_reasoning_effort ?? "low" },
      CANDIDATE: { prompt: String(p.system_prompt ?? ""), model: p.model_identifier ?? tier?.model_identifier ?? "openai/gpt-6-astra", effort: p.reasoning_effort ?? tier?.default_reasoning_effort ?? "low" },
    } as const;
    const batch = ex.source_task_ids.slice(ex.cursor, ex.cursor + 2);
    const { data: srcs } = await db.from("ai_tasks").select("id, input_snapshot").in("id", batch);
    let capped = false;
    // Sequential per item: reserve worst-case spend and claim the single send before any provider call.
    for (const s of srcs ?? []) for (const arm of ["BASELINE", "CANDIDATE"] as const) {
      const a = arms[arm];
      const input = ((s.input_snapshot as any[]) ?? []).filter((m) => m.role === "user" && typeof m.content === "string");
      const msgs = (a.prompt ? [{ role: "system", content: a.prompt }, ...input] : input) as any[];
      const price = models.find((m) => m.model_identifier === a.model);
      if (!price) {
        await db.from("replay_runs").upsert({ organization_id: ex.organization_id, experiment_id: ex.id, source_task_id: s.id, arm, model_identifier: a.model, reasoning_effort: a.effort, status: "FAILED", output: null, input_tokens: 0, output_tokens: 0, cost_usd: 0, latency_ms: null, error_code: "MODEL_NOT_MANAGED" }, { onConflict: "experiment_id,source_task_id,arm", ignoreDuplicates: true });
        continue;
      }
      const { replayWorstCaseUsd, REPLAY_MAX_OUTPUT_TOKENS, replayTruncated } = await import("@/lib/improve/recommend");
      const estimate = replayWorstCaseUsd(msgs, price);
      const { data: claimed, error: claimError } = await db.rpc("replay_claim_send", { _experiment: ex.id, _task: s.id, _arm: arm, _estimate: estimate });
      if (claimError) throw new Error("Replay spend could not be reserved");
      if (!claimed) {
        const { count } = await db.from("replay_send_claims").select("id", { count: "exact", head: true }).eq("experiment_id", ex.id).eq("source_task_id", s.id).eq("arm", arm);
        if (!count) capped = true; // not a duplicate, so the cap refused it
        continue;
      }
      const started = Date.now();
      const r = await runManagedAdapter(a.model, msgs, AbortSignal.timeout(90000), undefined, undefined, a.effort as any, REPLAY_MAX_OUTPUT_TOKENS);
      // Cut-off or refused answers keep their real usage/cost but are recorded as failed sends, never as complete answers.
      const cut = r.ok && replayTruncated(r.finishReason);
      const good = r.ok && !cut;
      const cost = r.ok ? (r.inputTokens * Number(price.input_cost_per_unit) + r.outputTokens * Number(price.output_cost_per_unit)) / 1e6 : null;
      await db.rpc("replay_settle_send", { _experiment: ex.id, _task: s.id, _arm: arm, _cost: cost as any });
      const { data: run } = await db.from("replay_runs").upsert({
        organization_id: ex.organization_id, experiment_id: ex.id, source_task_id: s.id, arm, model_identifier: a.model, reasoning_effort: a.effort,
        status: good ? "COMPLETED" : "FAILED", output: r.ok ? r.text.slice(0, 20000) : null, input_tokens: r.ok ? r.inputTokens : 0, output_tokens: r.ok ? r.outputTokens : 0,
        cost_usd: cost ?? 0, latency_ms: good ? Date.now() - started : null, error_code: good ? null : cut ? "OUTPUT_CAP_REACHED" : (r as any).code,
      }, { onConflict: "experiment_id,source_task_id,arm", ignoreDuplicates: true }).select("id").maybeSingle();
      if (run) await db.from("replay_outcome_evaluations").insert([
        { organization_id: ex.organization_id, experiment_id: ex.id, replay_run_id: run.id, definition_key: "technical", method: "DETERMINISTIC", status: "COMPLETED", conclusion: good && r.text.trim() ? "PASS" : "FAIL", criteria_version: null },
        { organization_id: ex.organization_id, experiment_id: ex.id, replay_run_id: run.id, definition_key: "fulfilment", method: "DETERMINISTIC", status: "NOT_EVALUATED", conclusion: null, criteria_version: null },
      ]);
    }
    const cursor = capped ? ex.cursor : ex.cursor + batch.length;
    const done = cursor >= ex.source_task_ids.length;
    const status = capped ? "STOPPED_COST_CAP" : done ? "COMPLETED" : "RUNNING";
    await db.from("replay_experiments").update({ cursor, status, completed_at: status === "RUNNING" ? null : new Date().toISOString() }).eq("id", ex.id);
    if (status === "COMPLETED") await db.from("improvement_candidates").update({ status: "TESTED" }).eq("id", ex.candidate_id).eq("status", "SCREEN_PASSED");
    return { status, cursor, total: ex.source_task_ids.length };
  });

/** Saves a tested candidate as a draft agent version (not live). Going live stays a separate admin action. */
export const saveCandidateAsVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ candidateId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: c } = await context.supabase.from("improvement_candidates").select("id, organization_id, agent_id, base_version_id, title, origin, proposal, status, eli_metadata").eq("id", data.candidateId).maybeSingle();
    if (!c) throw new Error("Candidate not found");
    const { data: isAdmin } = await context.supabase.rpc("has_org_role", { _org: c.organization_id, _min: "ADMIN" });
    if (!isAdmin) throw new Error("Only organisation admins can save a candidate as a version");
    assertEliAdvisoryBoundary(c.eli_metadata);
    if (c.status !== "TESTED" && c.status !== "ACCEPTED") throw new Error("Only candidates with a finished replay test can be saved as a version");
    const { data: last } = await context.supabase.from("acceptance_decisions").select("kind, verdict").eq("candidate_id", c.id).order("created_at", { ascending: false }).limit(5);
    const ev = (last ?? []).find((x) => x.kind === "EVALUATION");
    if (!ev || ev.verdict !== "ACCEPT") throw new Error("The latest evaluation must pass the acceptance policy (ACCEPT) before saving");
    const { data: pol } = await context.supabase.from("acceptance_policies").select("require_human_approval").eq("agent_id", c.agent_id).maybeSingle();
    const human = (last ?? []).find((x) => x.kind === "HUMAN");
    if ((pol?.require_human_approval ?? true) && human?.verdict !== "APPROVED") throw new Error("This agent's policy requires an admin to approve the change first");
    // Dual gate: the performance verdict above AND an independent ASSURE approval are both required.
    const { data: ad } = await context.supabase.from("assure_decisions").select("verdict").eq("candidate_id", c.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (ad?.verdict !== "APPROVE") throw new Error(ad ? `ASSURE verdict is ${ad.verdict.replace("_", " ").toLowerCase()} — it must be approved on the Assurance page first` : "Run assurance on this change (Assurance page) before saving it as a version");
    const { data: base } = await context.supabase.from("agent_versions").select("tool_slugs").eq("id", c.base_version_id).single();
    const p = c.proposal as any;
    const { data: vid, error } = await context.supabase.rpc("create_agent_version", {
      _agent: c.agent_id, _system_prompt: p.system_prompt ?? "", _model: p.model_identifier ?? "", _effort: p.reasoning_effort ?? "",
      _cache: !!p.cache_enabled, _tools: base?.tool_slugs ?? [], _notes: `Improve candidate: ${c.title} (${c.origin.toLowerCase()}-proposed, replay tested)`, _activate: false,
    });
    if (error) throw new Error(error.message);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("improvement_candidates").update({ status: "SAVED_AS_VERSION", saved_version_id: vid as string }).eq("id", c.id);
    return { versionId: vid as string };
  });

/** Scores a finished replay against the agent's acceptance policy. Deterministic rules; result stored immutably. */
export const evaluateExperiment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ experimentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ex } = await context.supabase.from("replay_experiments").select("id, organization_id, candidate_id, agent_id, status").eq("id", data.experimentId).maybeSingle();
    if (!ex) throw new Error("Experiment not found");
    await requireRole(context.supabase, ex.organization_id, "DEVELOPER");
    const { data: candidate, error: candidateError } = await context.supabase.from("improvement_candidates").select("eli_metadata").eq("id", ex.candidate_id).single();
    if (candidateError || !candidate) throw new Error("Candidate unavailable");
    assertEliAdvisoryBoundary(candidate.eli_metadata);
    if (ex.status === "RUNNING") throw new Error("Finish the replay test before scoring it");
    const { evaluateReplay, DEFAULT_POLICY } = await import("@/lib/improve/evaluate");
    const [{ data: runs }, { data: pol }] = await Promise.all([
      context.supabase.from("replay_runs").select("source_task_id, arm, status, output, output_tokens, cost_usd, latency_ms").eq("experiment_id", ex.id),
      context.supabase.from("acceptance_policies").select("*").eq("agent_id", ex.agent_id).maybeSingle(),
    ]);
    const policy = { ...DEFAULT_POLICY, ...(pol ? Object.fromEntries(Object.entries(pol).filter(([k]) => k in DEFAULT_POLICY).map(([k, v]) => [k, typeof v === "string" ? Number(v) : v])) : {}) } as typeof DEFAULT_POLICY;
    const r = evaluateReplay((runs ?? []) as any, policy);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("acceptance_decisions").insert({
      organization_id: ex.organization_id, candidate_id: ex.candidate_id, experiment_id: ex.id, kind: "EVALUATION",
      verdict: r.verdict, scores: r.scores as any, gates: r.gates as any, policy: policy as any, decided_by: context.userId,
    });
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("improvement_candidates").update({ status: r.verdict === "ACCEPT" ? "ACCEPTED" : r.verdict === "REJECT" ? "REJECTED" : "TESTED" }).eq("id", ex.candidate_id).in("status", ["TESTED", "ACCEPTED", "REJECTED"]);
    await supabaseAdmin.rpc("write_audit", { _org: ex.organization_id, _action: "improve.evaluation." + r.verdict.toLowerCase(), _etype: "improvement_candidate", _eid: ex.candidate_id, _prev: null as any, _new: { verdict: r.verdict, quality: r.scores.quality } as any, _meta: { experiment_id: ex.id } as any });
    return r;
  });

/** Human sign-off (ADMIN). Only possible after an ACCEPT evaluation; the proposer can't approve their own candidate. */
export const decideCandidate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ experimentId: z.string().uuid(), approve: z.boolean(), note: z.string().max(2000).default("") }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ex } = await context.supabase.from("replay_experiments").select("id, organization_id, candidate_id").eq("id", data.experimentId).maybeSingle();
    if (!ex) throw new Error("Experiment not found");
    await requireRole(context.supabase, ex.organization_id, "ADMIN");
    const { data: c, error: candidateError } = await context.supabase.from("improvement_candidates").select("created_by, origin, eli_metadata").eq("id", ex.candidate_id).single();
    if (candidateError || !c) throw new Error("Candidate unavailable");
    assertEliAdvisoryBoundary(c.eli_metadata);
    if (data.approve && c?.created_by === context.userId && c?.origin !== "TEMPLATE") throw new Error("You proposed this change, so another admin has to approve it");
    const { data: ev } = await context.supabase.from("acceptance_decisions").select("verdict").eq("candidate_id", ex.candidate_id).eq("kind", "EVALUATION").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (data.approve && ev?.verdict !== "ACCEPT") throw new Error("Only candidates whose latest evaluation is ACCEPT can be approved");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("acceptance_decisions").insert({
      organization_id: ex.organization_id, candidate_id: ex.candidate_id, experiment_id: ex.id, kind: "HUMAN",
      verdict: data.approve ? "APPROVED" : "DECLINED", note: data.note || null, decided_by: context.userId,
    });
    if (error) throw new Error(error.message);
    if (!data.approve) await supabaseAdmin.from("improvement_candidates").update({ status: "REJECTED" }).eq("id", ex.candidate_id);
    await supabaseAdmin.rpc("write_audit", { _org: ex.organization_id, _action: data.approve ? "improve.candidate.approved" : "improve.candidate.declined", _etype: "improvement_candidate", _eid: ex.candidate_id, _prev: null as any, _new: { note: data.note } as any, _meta: {} as any });
    return { ok: true };
  });

/** Build 11: an ADMIN derives a separate executable candidate from an advisory ELI recommendation. The ELI row is never changed. */
export const deriveCandidateFromEli = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ eliCandidateId: z.string().uuid(), title: z.string().min(1).max(200), proposal: ProposalSchema }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { data: s } = await context.supabase.from("improvement_candidates").select("id, organization_id, agent_id, base_version_id, eli_metadata, title").eq("id", data.eliCandidateId).maybeSingle();
    if (!s || !s.eli_metadata) throw new Error("ELI recommendation not found");
    await requireRole(context.supabase, s.organization_id, "ADMIN");
    const meta = s.eli_metadata as any;
    const criteriaVersion = Number(meta.criteria_version);
    if (meta.version !== 2 || !Number.isInteger(criteriaVersion) || criteriaVersion < 1) throw new Error("This recommendation has no exact outcome-criteria version to test against");
    const { data: base } = await context.supabase.from("agent_versions").select("id, system_prompt, model_identifier, reasoning_effort, cache_enabled, tool_slugs").eq("id", s.base_version_id).single();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const models = await managedModels(supabaseAdmin, s.organization_id);
    const screening = screenCandidate(data.proposal, base as any, models.map((m) => m.model_identifier));
    const { data: row, error } = await supabaseAdmin.from("improvement_candidates").insert({
      organization_id: s.organization_id, agent_id: s.agent_id, base_version_id: s.base_version_id, title: data.title,
      rationale: `Derived from ELI recommendation “${s.title}”. Advisory evidence; requires replay, ASSURE and ACCEPT.`, diagnosis_rule: null, origin: "HUMAN",
      proposal: data.proposal as any, status: screening.pass ? "SCREEN_PASSED" : "SCREEN_FAILED", screening: screening as any, created_by: context.userId,
      eli_source_candidate_id: s.id, criteria_version: criteriaVersion,
    }).select("id").single();
    if (error) throw new Error(error.code === "23505" ? "A candidate has already been derived from this recommendation" : error.message);
    await supabaseAdmin.rpc("write_audit", { _org: s.organization_id, _action: "improve.candidate.derived_from_eli", _etype: "improvement_candidate", _eid: row.id, _prev: null as any, _new: { source: s.id, criteria_version: criteriaVersion, pass: screening.pass } as any, _meta: {} as any });
    return { id: row.id, screening };
  });

/** Build 11: read-only advisory recommendation for one replay experiment. Never authorises promotion. */
export const getReplayRecommendation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ experimentId: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: ex } = await db.from("replay_experiments").select("id, status, source_task_ids, sample_scope, spent_usd, reserved_usd, unknown_exposure_usd").eq("id", data.experimentId).maybeSingle();
    if (!ex) throw new Error("Experiment not found");
    const [runs, claims, outcomes] = await Promise.all([
      db.from("replay_runs").select("id, source_task_id, arm, status, latency_ms, cost_usd").eq("experiment_id", ex.id),
      db.from("replay_send_claims").select("source_task_id, arm, status, settled_cost_usd").eq("experiment_id", ex.id),
      db.from("replay_outcome_evaluations").select("replay_run_id, definition_key, status, conclusion").eq("experiment_id", ex.id),
    ]);
    if (runs.error || claims.error || outcomes.error) throw new Error("Replay evidence unavailable");
    const { recommendReplay } = await import("@/lib/improve/recommend");
    const rec = recommendReplay({ experimentStatus: ex.status, sourceTaskIds: ex.source_task_ids, runs: runs.data as any, claims: claims.data as any, outcomes: outcomes.data as any });
    if (ex.sample_scope !== "EXACT_BASELINE_VERSION") { rec.verdict = "INSUFFICIENT_EVIDENCE"; rec.limitations.unshift("This replay sampled recent agent runs, not runs of the exact baseline version."); }
    return { ...rec, exposure: { spent: Number(ex.spent_usd), reserved: Number(ex.reserved_usd), unknown: Number(ex.unknown_exposure_usd) } };
  });

/** Blind paired fulfilment review against the candidate's exact outcome criteria. Display only; never reveals which side is the candidate. */
export const getReplayReview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ experimentId: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: ex } = await db.from("replay_experiments").select("id, organization_id, status, candidate_id, created_by, source_task_ids").eq("id", data.experimentId).maybeSingle();
    if (!ex) throw new Error("Experiment not found");
    const { data: c } = await db.from("improvement_candidates").select("agent_id, created_by, criteria_version").eq("id", ex.candidate_id).single();
    if (!c) throw new Error("Candidate unavailable");
    const { data: dev } = await db.rpc("has_org_role", { _org: ex.organization_id, _min: "DEVELOPER" });
    const { reviewBlocker, blindOrder } = await import("@/lib/improve/review");
    const blocker = reviewBlocker({ userId: context.userId, isDeveloper: !!dev, proposer: c.created_by, starter: ex.created_by, criteriaVersion: c.criteria_version, experimentStatus: ex.status });
    let criteria: { objective: string; required_dimensions: string[] } | null = null;
    if (c.criteria_version) {
      const { data: pol } = await db.from("acceptance_policies").select("eli_outcome_criteria").eq("agent_id", c.agent_id).maybeSingle();
      const v = (pol?.eli_outcome_criteria as any[] | undefined)?.[c.criteria_version - 1]?.criteria;
      if (v) criteria = { objective: String(v.objective), required_dimensions: v.required_dimensions ?? [] };
    }
    if (blocker || !criteria) return { blocker: blocker ?? "The outcome criteria for this candidate couldn't be loaded.", criteria, items: [] };
    const [runs, outs, tasks] = await Promise.all([
      db.from("replay_runs").select("id, source_task_id, arm, status, output").eq("experiment_id", ex.id),
      db.from("replay_outcome_evaluations").select("replay_run_id, definition_key, status, conclusion, created_by").eq("experiment_id", ex.id).eq("definition_key", "fulfilment"),
      db.from("ai_tasks").select("id, input_snapshot").in("id", ex.source_task_ids),
    ]);
    if (runs.error || outs.error || tasks.error) throw new Error("Replay evidence unavailable");
    const clip = (s: string) => (s.length > 4000 ? `${s.slice(0, 4000)}…` : s);
    const items = ex.source_task_ids.map((tid: string) => {
      const t = tasks.data.find((x) => x.id === tid);
      const input = ((t?.input_snapshot as any[]) ?? []).filter((m) => m.role === "user" && typeof m.content === "string").map((m) => clip(m.content)).join("\n\n");
      const answers = blindOrder(ex.id, tid).map((arm, i) => {
        const r = runs.data.find((x) => x.source_task_id === tid && x.arm === arm);
        const done = outs.data.find((o) => o.replay_run_id === r?.id && o.status === "COMPLETED");
        return r ? { runId: r.id, label: `Answer ${i + 1}`, reviewable: r.status === "COMPLETED", text: r.status === "COMPLETED" ? clip(r.output ?? "") : "This send did not complete, so it counts as not meeting the task.", conclusion: done?.conclusion ?? null } : null;
      }).filter(Boolean);
      return { taskId: tid, input: clip(input), answers };
    });
    return { blocker: null, criteria, items };
  });

export const recordReplayFulfilment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ experimentId: z.string().uuid(), runId: z.string().uuid(), conclusion: z.enum(["PASS", "FAIL"]) }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: run } = await db.from("replay_runs").select("id, experiment_id, organization_id").eq("id", data.runId).maybeSingle();
    if (!run || run.experiment_id !== data.experimentId) throw new Error("Answer not found in this replay");
    const { data: ex } = await db.from("replay_experiments").select("status, candidate_id, created_by").eq("id", data.experimentId).single();
    const { data: c } = await db.from("improvement_candidates").select("created_by, criteria_version").eq("id", ex!.candidate_id).single();
    const { data: dev } = await db.rpc("has_org_role", { _org: run.organization_id, _min: "DEVELOPER" });
    const { reviewBlocker } = await import("@/lib/improve/review");
    const blocker = reviewBlocker({ userId: context.userId, isDeveloper: !!dev, proposer: c!.created_by, starter: ex!.created_by, criteriaVersion: c!.criteria_version, experimentStatus: ex!.status });
    if (blocker) throw new Error(blocker);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("replay_outcome_evaluations").insert({ organization_id: run.organization_id, experiment_id: data.experimentId, replay_run_id: run.id, definition_key: "fulfilment", definition_version: 2, criteria_version: c!.criteria_version, method: "HUMAN", status: "COMPLETED", conclusion: data.conclusion, created_by: context.userId });
    if (error) throw new Error(error.code === "23505" ? "This answer has already been judged" : "The review couldn't be recorded");
    return { ok: true };
  });
