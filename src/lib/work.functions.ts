// Workspace: Objective -> Plan -> Run -> Result. Runs go through the normal runtime so telemetry and billing stay the single source.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Step = z.object({ title: z.string().min(1).max(200), detail: z.string().max(600).default("") });
export type PlanStep = z.infer<typeof Step>;

const ObjectiveIn = z.object({
  orgId: z.string().uuid(),
  id: z.string().uuid().optional(),
  objective: z.string().min(3).max(4000),
  source: z.string().max(20000).optional(),
  output_pref: z.string().max(200).optional(),
  advanced: z.object({ budget_usd: z.number().min(0).max(100).optional(), constraints: z.string().max(1000).optional() }).optional(),
});

async function requireRole(sb: any, org: string, min: string) {
  const { data } = await sb.rpc("has_org_role", { _org: org, _min: min });
  if (!data) throw new Error("You need developer rights in this organisation to plan and run work.");
}

async function managedModel(db: any, org: string) {
  const { data } = await db.rpc("ensure_managed_runtime", { _org: org });
  const modelId = (Array.isArray(data) ? data[0] : data)?.model_id;
  const { data: m } = await db.from("models").select("model_identifier, input_cost_per_unit, output_cost_per_unit").eq("id", modelId).maybeSingle();
  return m ?? { model_identifier: "openai/gpt-6-astra", input_cost_per_unit: 2.5, output_cost_per_unit: 10 };
}

function estimate(chars: number, steps: number, m: { input_cost_per_unit: number; output_cost_per_unit: number }) {
  const inTok = Math.ceil(chars / 4) + 300;
  const outTok = 250 + steps * 350;
  const usd = (inTok * Number(m.input_cost_per_unit) + outTok * Number(m.output_cost_per_unit)) / 1_000_000;
  return { input_tokens: inTok, output_tokens: outTok, cost_usd: Math.round(usd * 10000) / 10000, seconds: 20 + steps * 20 };
}

/** Ask the managed model for a short, human-readable plan. Saves the objective + plan. */
export const planObjective = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => ObjectiveIn.parse(d))
  .handler(async ({ data, context }) => {
    await requireRole(context.supabase, data.orgId, "DEVELOPER");
    const { runManagedAdapter } = await import("@/lib/runtime/gateway-adapter.server");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const m = await managedModel(db, data.orgId);
    const prompt = [
      "You plan AI work. Return ONLY JSON: {\"steps\":[{\"title\":\"...\",\"detail\":\"...\"}]}.",
      "3 to 8 steps, plain language, each title under 60 characters, detail one sentence. No markdown.",
      `Objective: ${data.objective}`,
      data.output_pref ? `Desired output: ${data.output_pref}` : "",
      data.advanced?.constraints ? `Constraints: ${data.advanced.constraints}` : "",
      data.source ? `Source material is attached (${data.source.length} characters).` : "",
    ].filter(Boolean).join("\n");
    const r = await runManagedAdapter(m.model_identifier, [{ role: "user", content: prompt }], AbortSignal.timeout(60_000));
    if (!r.ok) throw new Error(r.message);
    let steps: PlanStep[];
    try {
      const json = JSON.parse(r.text.slice(r.text.indexOf("{"), r.text.lastIndexOf("}") + 1));
      steps = z.array(Step).min(1).max(12).parse(json.steps);
    } catch {
      throw new Error("Gateway couldn't produce a readable plan. Try describing the objective more concretely.");
    }
    const est = estimate(data.objective.length + (data.source?.length ?? 0), steps.length, m);
    const row = {
      organization_id: data.orgId, objective: data.objective, inputs: data.source ? { source: data.source } : {},
      output_pref: data.output_pref ?? "", advanced: data.advanced ?? {}, plan: steps, estimate: est, status: "PLANNED",
    };
    const q = data.id
      ? context.supabase.from("work_objectives").update(row).eq("id", data.id).select("id").single()
      : context.supabase.from("work_objectives").insert({ ...row, created_by: context.userId }).select("id").single();
    const { data: saved, error } = await q;
    if (error) throw new Error(error.message);
    return { id: saved.id as string, steps, estimate: est };
  });

/** Save an edited plan (reorder / add / remove / rewrite steps). */
export const savePlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), steps: z.array(Step).min(1).max(12), output_pref: z.string().max(200).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("work_objectives").update({ plan: data.steps, ...(data.output_pref !== undefined ? { output_pref: data.output_pref } : {}) }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Run a saved plan through the normal runtime (recorded as a run, metered and billed as usual). */
export const runObjective = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: obj } = await context.supabase.from("work_objectives").select("*").eq("id", data.id).maybeSingle();
    if (!obj) throw new Error("Objective not found");
    await requireRole(context.supabase, obj.organization_id, "DEVELOPER");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { runRequest } = await import("@/lib/runtime/generate.server");

    // One "workspace" application per org carries signed-in runs.
    let { data: app } = await db.from("applications").select("id, slug, environment").eq("organization_id", obj.organization_id).eq("slug", "workspace").maybeSingle();
    if (!app) {
      const ins = await db.from("applications").insert({ organization_id: obj.organization_id, name: "Workspace", slug: "workspace", description: "Work planned and run from the Gateway workspace.", environment: "PRODUCTION", created_by: context.userId }).select("id, slug, environment").single();
      if (ins.error) throw new Error(ins.error.message);
      app = ins.data;
    }
    const steps = (obj.plan as PlanStep[]).map((s, i) => `${String(i + 1).padStart(2, "0")}. ${s.title}${s.detail ? ` — ${s.detail}` : ""}`).join("\n");
    const src = (obj.inputs as { source?: string })?.source;
    const body = {
      application: app.slug,
      input: [
        { role: "system", content: `Carry out this plan step by step and return the finished result.${obj.output_pref ? ` Output format: ${obj.output_pref}.` : ""} Write plain text without markdown symbols (no #, *, or | tables): a short heading line per step, then a final RESULT section.\n\nPlan:\n${steps}` },
        { role: "user", content: `${obj.objective}${src ? `\n\nSource material:\n${src}` : ""}` },
      ],
      options: { timeout_ms: 120_000 },
      metadata: { source: "workspace", objective_id: obj.id },
    };
    await context.supabase.from("work_objectives").update({ status: "RUNNING" }).eq("id", obj.id);
    const out = await runRequest(
      new Request("http://workspace.internal/run", { method: "POST", body: JSON.stringify(body) }), "sync", undefined, undefined,
      { db, key: { key_id: null, organization_id: obj.organization_id, application_id: app.id, environment: app.environment } },
    );
    let res: any;
    if (out.kind === "response") res = await out.response.json().catch(() => ({ error: { message: "Run failed" } }));
    else res = out.body;
    const text = extractText(res.output);
    const ok = !res.error && res.status !== "failed";
    const result = { text, cost_usd: res.cost?.amount ?? 0, latency_ms: res.latency_ms ?? null, model: res.model?.name ?? null, tokens: res.usage?.total_tokens ?? 0, error: res.error?.message ?? null, cache_hit: !!res.cache_hit };
    await context.supabase.from("work_objectives").update({ status: ok ? "COMPLETED" : "FAILED", last_task_id: res.id ?? null, last_result: result }).eq("id", obj.id);
    return { ok, taskId: (res.id as string) ?? null, ...result };
  });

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
