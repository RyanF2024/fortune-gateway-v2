// ASSURE monitoring settings and on-demand checks. ADMIN only; writes via service role after the role check.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function agentOrgAdmin(sb: any, agentId: string) {
  const { data: agent } = await sb.from("agents").select("id, organization_id").eq("id", agentId).maybeSingle();
  if (!agent) throw new Error("Agent not found");
  const { data: ok } = await sb.rpc("has_org_role", { _org: agent.organization_id, _min: "ADMIN" });
  if (!ok) throw new Error("You need admin rights for this");
  return agent as { id: string; organization_id: string };
}

export const setAssureMonitor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ agentId: z.string().uuid(), enabled: z.boolean(), intervalHours: z.number().int().min(1).max(168), costCapUsd: z.number().min(0.05).max(5) }).parse(d))
  .handler(async ({ data, context }) => {
    const agent = await agentOrgAdmin(context.supabase, data.agentId);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { error } = await db.from("assure_monitors").upsert({
      organization_id: agent.organization_id, agent_id: agent.id, enabled: data.enabled, interval_hours: data.intervalHours, cost_cap_usd: data.costCapUsd, created_by: context.userId,
    }, { onConflict: "agent_id" });
    if (error) throw new Error(error.message);
    await db.rpc("write_audit", { _org: agent.organization_id, _action: "assure.monitor.set", _etype: "agent", _eid: agent.id, _prev: null as any, _new: data as any, _meta: {} as any });
    return { ok: true };
  });

export const checkAssureMonitorNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ agentId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await agentOrgAdmin(context.supabase, data.agentId);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { runMonitorCheck } = await import("@/lib/assure/monitor.server");
    const r = await runMonitorCheck(db, data.agentId, "MANUAL");
    return { status: r.status as string, drift: r.drift_count as number };
  });
