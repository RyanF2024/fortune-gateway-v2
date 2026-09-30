// Playbook execution: every step goes through the normal Gateway runtime (runRequest), so runs, cost, waste and billing stay the single source.
// playbook_runs only stores the lineage (ai_task ids per step) plus snapshots and the deterministic evaluation.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fillInputs, normalizeConfig, slugify, newStepId, type PbStepResult, type PbConfig } from "@/lib/playbooks/types";
import { evaluateRun } from "@/lib/playbooks/evaluate";

async function requireRunRole(sb: any, org: string, playbookId: string) {
  const { data: pb } = await sb.from("playbooks").select("run_min_role").eq("id", playbookId).maybeSingle();
  const min = pb?.run_min_role ?? "DEVELOPER";
  const need = ["VIEWER"].includes(min) ? "OPERATOR" : min; // running spends money: floor at OPERATOR
  const { data } = await sb.rpc("has_org_role", { _org: org, _min: need });
  if (!data) throw new Error(`Your role can't run this playbook (needs ${need.toLowerCase()} or above).`);
}

async function requireDev(sb: any, org: string) {
  const { data } = await sb.rpc("has_org_role", { _org: org, _min: "DEVELOPER" });
  if (!data) throw new Error("You need developer rights in this organisation to run playbooks.");
}

async function workspaceApp(db: any, org: string, userId: string) {
  const { data: app } = await db.from("applications").select("id, slug, environment").eq("organization_id", org).eq("slug", "workspace").maybeSingle();
  if (app) return app;
  const ins = await db.from("applications").insert({ organization_id: org, name: "Workspace", slug: "workspace", description: "Work planned and run from the Gateway workspace.", environment: "PRODUCTION", created_by: userId }).select("id, slug, environment").single();
  if (ins.error) throw new Error(ins.error.message);
  return ins.data;
}

function extractText(o: unknown): string {
  if (typeof o === "string") return o;
  if (Array.isArray(o)) return o.map(extractText).join("");
  if (o && typeof o === "object") {
    const r = o as Record<string, unknown>;
    if (typeof r["text"] === "string") return r["text"];
    if (typeof r["content"] === "string") return r["content"];
    if (r["content"]) return extractText(r["content"]);
  }
  return "";
}

/** Start a run of a playbook version (defaults to the current published version). Validates required inputs. */
export const startPlaybookRun = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ playbookId: z.string().uuid(), versionId: z.string().uuid().optional(), agentId: z.string().uuid().optional(), inputs: z.record(z.string(), z.string().max(50_000)) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: pb } = await context.supabase.from("playbooks").select("id, organization_id, current_version_id, status").eq("id", data.playbookId).maybeSingle();
    if (!pb) throw new Error("Playbook not found");
    await requireRunRole(context.supabase, pb.organization_id, pb.id);
    if (data.agentId) {
      const { data: link } = await context.supabase.from("playbook_agents").select("id").eq("playbook_id", pb.id).eq("agent_id", data.agentId).maybeSingle();
      if (!link) throw new Error("This playbook doesn't apply to that agent.");
    }
    if (pb.status === "ARCHIVED") throw new Error("This playbook is archived. Restore it to run it.");
    const versionId = data.versionId ?? pb.current_version_id;
    if (!versionId) throw new Error("Publish a version before running this playbook.");
    const { data: v } = await context.supabase.from("playbook_versions").select("id, playbook_id, configuration").eq("id", versionId).maybeSingle();
    if (!v || v.playbook_id !== pb.id) throw new Error("Version not found for this playbook");
    const cfg = normalizeConfig(v.configuration);
    const missing = cfg.inputs.filter((i) => i.required && !(data.inputs[i.name] ?? i.default_value ?? "").trim()).map((i) => i.label || i.name);
    if (missing.length) throw new Error(`Fill in: ${missing.join(", ")}`);
    const values = Object.fromEntries(cfg.inputs.map((i) => [i.name, data.inputs[i.name] ?? i.default_value ?? ""]));
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: run, error } = await db.from("playbook_runs").insert({ organization_id: pb.organization_id, playbook_id: pb.id, playbook_version_id: v.id, input_snapshot: values, agent_id: data.agentId ?? null, created_by: context.userId }).select("id").single();
    if (error) throw new Error(error.message);
    return { runId: run.id as string, steps: cfg.steps.map((s) => ({ id: s.id, name: s.name, enabled: s.enabled })) };
  });

/** Execute one step of a run through the runtime. The client calls this per step for live progress; the last step finalises and evaluates. */
export const runPlaybookStep = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ runId: z.string().uuid(), index: z.number().int().min(0).max(50) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: run } = await context.supabase.from("playbook_runs").select("*").eq("id", data.runId).maybeSingle();
    if (!run) throw new Error("Run not found");
    await requireRunRole(context.supabase, run.organization_id, run.playbook_id);
    if (run.status !== "RUNNING") throw new Error(`Run is ${run.status.toLowerCase()}`);
    const results = (run.step_results as PbStepResult[]) ?? [];
    if (results.length !== data.index) throw new Error("Steps must run in order");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: v } = await db.from("playbook_versions").select("configuration").eq("id", run.playbook_version_id).single();
    const cfg = normalizeConfig(v?.configuration);
    const step = cfg.steps[data.index];
    if (!step) throw new Error("No such step");
    const values = run.input_snapshot as Record<string, string>;

    let r: PbStepResult;
    if (!step.enabled) {
      r = { step_id: step.id, name: step.name, status: "SKIPPED", ai_task_id: null, model: null, cost: 0, latency_ms: 0, tokens_input: 0, tokens_output: 0, text: "", error: null };
    } else {
      const { runRequest } = await import("@/lib/runtime/generate.server");
      const app = await workspaceApp(db, run.organization_id, context.userId);
      const isLast = data.index === cfg.steps.length - 1;
      const prior = results.filter((x) => x.status === "COMPLETED").map((x) => `## ${x.name}\n${x.text}`).join("\n\n");
      const inputsBlock = cfg.inputs.map((i) => `${i.label || i.name}: ${values[i.name] ?? ""}`).join("\n");
      const system = [
        `You are executing step ${data.index + 1} of ${cfg.steps.length} ("${step.name}", a ${step.type} step) of a reusable playbook.`,
        step.role ? `Work as the ${step.role} for this step.` : "",
        "Do only this step. Write plain text without markdown symbols.",
        isLast && cfg.output.format ? `This is the final step. Output format: ${cfg.output.format}.` : "",
        cfg.constraints ? `Constraints: ${cfg.constraints}` : "",
      ].filter(Boolean).join(" ");
      const user = [`Step instruction:\n${fillInputs(step.instruction, values)}`, inputsBlock ? `Inputs:\n${inputsBlock}` : "", prior ? `Results of earlier steps:\n${prior}` : ""].filter(Boolean).join("\n\n");
      const body: Record<string, unknown> = {
        application: app.slug,
        input: [{ role: "system", content: system }, { role: "user", content: user.slice(0, 95_000) }],
        options: { timeout_ms: 120_000 },
        metadata: { source: "playbook", playbook_id: run.playbook_id, playbook_version_id: run.playbook_version_id, playbook_run_id: run.id, step_id: step.id, ...(run.agent_id ? { agent_id: run.agent_id } : {}) },
      };
      if (step.model && step.model !== "auto") body["model"] = step.model;
      const out = await runRequest(
        new Request("http://playbook.internal/run", { method: "POST", body: JSON.stringify(body) }), "sync", undefined, undefined,
        { db, key: { key_id: null, organization_id: run.organization_id, application_id: app.id, environment: app.environment } },
      );
      const res: any = out.kind === "response" ? await out.response.json().catch(() => ({ error: { message: "Step failed" } })) : out.body;
      const ok = !res.error && res.status !== "failed";
      r = {
        step_id: step.id, name: step.name, status: ok ? "COMPLETED" : "FAILED", ai_task_id: res.id ?? null, model: res.model?.name ?? null,
        cost: Number(res.cost?.amount ?? 0), latency_ms: Number(res.latency_ms ?? 0), tokens_input: Number(res.usage?.input_tokens ?? 0), tokens_output: Number(res.usage?.output_tokens ?? 0),
        text: ok ? extractText(res.output) : "", error: ok ? null : (res.error?.message ?? "Step failed"),
      };
    }

    const all = [...results, r];
    const sum = (k: "cost" | "latency_ms" | "tokens_input" | "tokens_output") => all.reduce((s, x) => s + x[k], 0);
    const done = r.status === "FAILED" || all.length === cfg.steps.length;
    const patch: Record<string, unknown> = { step_results: all, cost: sum("cost"), latency_ms: sum("latency_ms"), tokens_input: sum("tokens_input"), tokens_output: sum("tokens_output") };
    if (done) {
      const finalText = [...all].reverse().find((x) => x.status === "COMPLETED")?.text ?? "";
      patch["status"] = r.status === "FAILED" ? "FAILED" : "COMPLETED";
      patch["completed_at"] = new Date().toISOString();
      patch["output_snapshot"] = { text: finalText };
      if (r.status !== "FAILED") patch["evaluation_summary"] = evaluateRun(cfg.evaluations, { text: finalText, cost: sum("cost"), latency_ms: sum("latency_ms") });
    }
    const { error } = await db.from("playbook_runs").update(patch as never).eq("id", run.id);
    if (error) throw new Error(error.message);
    return { step: r, done, status: (patch["status"] as string) ?? "RUNNING", evaluation: patch["evaluation_summary"] ?? null, cost: sum("cost"), latency_ms: sum("latency_ms") };
  });

/** Turn a planned workspace objective into a draft playbook for the user to review (never auto-published). */
export const createPlaybookFromObjective = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ objectiveId: z.string().uuid(), name: z.string().min(2).max(120) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: obj } = await context.supabase.from("work_objectives").select("*").eq("id", data.objectiveId).maybeSingle();
    if (!obj) throw new Error("Objective not found");
    await requireDev(context.supabase, obj.organization_id);
    const hasSource = !!(obj.inputs as { source?: string })?.source;
    const cfg: PbConfig = {
      inputs: [
        { name: "objective", label: "Objective", type: "long_text", required: true, default_value: obj.objective },
        ...(hasSource ? [{ name: "source", label: "Source material", type: "long_text" as const, required: false }] : []),
      ],
      steps: ((obj.plan as { title: string; detail: string }[]) ?? []).map((s) => ({
        id: newStepId(), name: s.title, type: "analyse" as const, instruction: `${s.detail || s.title}\n\nObjective: {{objective}}${hasSource ? "\n\nSource: {{source}}" : ""}`, model: "auto", enabled: true,
      })),
      output: { format: obj.output_pref ?? "" },
      evaluations: [],
      ...((obj.advanced as { constraints?: string })?.constraints ? { constraints: (obj.advanced as { constraints: string }).constraints } : {}),
    };
    const slug = `${slugify(data.name)}-${Math.random().toString(36).slice(2, 6)}`;
    const { data: pb, error } = await context.supabase.from("playbooks").insert({ organization_id: obj.organization_id, name: data.name, slug, purpose: obj.objective, source_objective_id: obj.id, created_by: context.userId }).select("id").single();
    if (error) throw new Error(error.message);
    const { error: e2 } = await context.supabase.from("playbook_versions").insert({ organization_id: obj.organization_id, playbook_id: pb.id, version_number: 1, purpose: obj.objective, configuration: cfg, change_note: "Created from a workspace plan", created_by: context.userId });
    if (e2) throw new Error(e2.message);
    return { id: pb.id as string };
  });
