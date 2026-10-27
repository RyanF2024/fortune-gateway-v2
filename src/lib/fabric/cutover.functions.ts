import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { rolloutConfigSchema, STATES, expansionGate, type Rollout, type CutoverMetrics } from "./cutover";

export const getCutover = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(input => z.object({ org: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: member, error } = await context.supabase.rpc("is_org_member", { _org: data.org });
    if (error || !member) throw new Error("Workspace membership required.");
    const [rows, apps, agents, audit] = await Promise.all([
      context.supabase.from("fabric_rollouts").select("*").eq("organization_id", data.org).order("created_at", { ascending: false }),
      context.supabase.from("applications").select("id,name").eq("organization_id", data.org),
      context.supabase.from("agents").select("id,name,application_id").eq("organization_id", data.org),
      context.supabase.from("audit_events").select("id,action,created_at,metadata,entity_id").eq("organization_id", data.org).eq("entity_type", "fabric_rollout").order("created_at", { ascending: false }).limit(30),
    ]);
    if ([rows, apps, agents, audit].some(r => r.error)) throw new Error("Cutover records could not be loaded.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const checkedAt = new Date().toISOString();
    const rollouts = await Promise.all((rows.data ?? []).map(async row => {
      const { data: metrics, error: me } = await db.rpc("fabric_cutover_metrics", { _id: row.id });
      if (me) throw new Error("Cutover evidence is unavailable.");
      const r = row as Rollout; const m = metrics as unknown as CutoverMetrics;
      return { ...r, metrics: m, expansionBlocks: expansionGate(r, m, checkedAt), state_reason: row.state_reason };
    }));
    return { rollouts, apps: apps.data ?? [], agents: agents.data ?? [], audit: audit.data ?? [], checkedAt, enabled: process.env["EXECUTION_FABRIC_CUTOVER"] === "true", dispatchEnabled: process.env["EXECUTION_FABRIC_DISPATCH"] === "true" };
  });

const changeSchema = z.object({ org: z.string().uuid(), action: z.enum(["create", "configure", "transition"]), id: z.string().uuid().optional(), version: z.number().int().positive().optional(), app: z.string().uuid().optional(), agent: z.string().uuid().nullable().optional(), config: rolloutConfigSchema.optional(), to: z.enum(STATES).optional(), reason: z.string().trim().min(3).max(1000), traffic: z.number().int().min(1).max(100).optional(), checkedAt: z.string().datetime().optional() });
export const changeCutover = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(input => changeSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: admin, error } = await context.supabase.rpc("has_org_role", { _org: data.org, _min: "ADMIN" });
    if (error || !admin) throw new Error("Admin rights required.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    if (data.action === "create") {
      if (!data.config || !data.app) throw new Error("Application and configuration required.");
      const { error: e } = await db.from("fabric_rollouts").insert({ ...data.config, organization_id: data.org, application_id: data.app, agent_id: data.agent ?? null, created_by: context.userId, state_changed_by: context.userId, state_reason: data.reason });
      if (e) throw new Error("Could not create rollout. Check its scope and whether one already exists.");
    } else {
      if (!data.id || !data.version) throw new Error("Rollout and current version required.");
      const { data: row, error: re } = await context.supabase.from("fabric_rollouts").select("*").eq("organization_id", data.org).eq("id", data.id).single();
      if (re || !row) throw new Error("Rollout not found.");
      if (data.action === "configure") {
        if (!data.config) throw new Error("Configuration required.");
        const { error: e } = await db.rpc("fabric_rollout_configure", { _id: row.id, _expected_version: data.version, _config: { ...data.config, actor: context.userId, reason: data.reason } as never });
        if (e) throw new Error("Configuration changed or rollout is live. Refresh and pause before editing.");
        await db.from("fabric_rollouts").update({ state_changed_by: context.userId, state_reason: data.reason }).eq("id", row.id);
      } else {
        if (!data.to) throw new Error("Next state required.");
        if (data.to === "EXPANDED") {
          if (!data.checkedAt || Date.now() - Date.parse(data.checkedAt) > 300000 || Date.parse(data.checkedAt) > Date.now()) throw new Error("Refresh the evidence before expanding.");
        }
        const { error: e } = await db.rpc("fabric_cutover_transition", { _id: row.id, _expected_version: data.version, _to: data.to, _reason: data.reason, _actor: context.userId, ...(data.traffic === undefined ? {} : { _traffic: data.traffic }) });
        if (e) throw new Error("Transition refused: refresh the rollout and review the evidence, limits and next allowed state.");
      }
    }
    return { ok: true };
  });