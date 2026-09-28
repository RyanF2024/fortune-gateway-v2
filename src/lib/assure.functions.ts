// ASSURE: independent verification of proposed agent changes. Writes go through service role after role checks.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assureCandidate, type Policy } from "@/lib/assure/checks";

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
    const [{ data: base }, { data: contract }, { data: pols }, { data: agent }] = await Promise.all([
      db.from("agent_versions").select("system_prompt, model_identifier, reasoning_effort, cache_enabled, tool_slugs").eq("id", cand.base_version_id).single(),
      db.from("agent_contracts").select("allowed_tools, forbidden_tools, allowed_data_domains, forbidden_data_domains, human_approval_requirements").eq("agent_id", cand.agent_id).maybeSingle(),
      db.from("assure_policies").select("id, name, category, mode, rule_type, params").eq("organization_id", cand.organization_id).eq("status", "ACTIVE"),
      db.from("agents").select("active_version_id").eq("id", cand.agent_id).single(),
    ]);
    if (!base) throw new Error("Base version not found");
    const r = assureCandidate({ base, proposal: (cand.proposal ?? {}) as Record<string, unknown>, contract: contract ?? null, policies: (pols ?? []) as Policy[], baseIsLive: agent?.active_version_id === cand.base_version_id });
    const { data: row, error } = await db.from("assure_decisions").insert({
      organization_id: cand.organization_id, agent_id: cand.agent_id, candidate_id: cand.id, kind: "AUTOMATED", verdict: r.verdict,
      assurance_level: "A1", risk: r.risk, checks: r.checks as any, authority_diff: r.diff as any, reason: r.reason, decided_by: context.userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    return { id: row.id, verdict: r.verdict };
  });

/** Human review of a MANUAL_REVIEW decision. ADMIN only, and never the candidate's author. BLOCK/REJECT can't be overridden. */
export const reviewAssurance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ candidateId: z.string().uuid(), approve: z.boolean(), reason: z.string().min(3).max(2000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: cand } = await context.supabase.from("improvement_candidates").select("id, organization_id, agent_id, created_by, origin").eq("id", data.candidateId).maybeSingle();
    if (!cand) throw new Error("Candidate not found");
    await requireRole(context.supabase, cand.organization_id, "ADMIN");
    if (cand.created_by === context.userId && cand.origin !== "TEMPLATE") throw new Error("You proposed this change, so someone else must review it");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: last } = await db.from("assure_decisions").select("verdict, risk, checks, authority_diff").eq("candidate_id", cand.id).eq("kind", "AUTOMATED").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!last) throw new Error("Run assurance first");
    if (last.verdict !== "MANUAL_REVIEW") throw new Error(`The automated verdict is ${last.verdict}; only MANUAL_REVIEW can be decided by a person`);
    const { error } = await db.from("assure_decisions").insert({
      organization_id: cand.organization_id, agent_id: cand.agent_id, candidate_id: cand.id, kind: "HUMAN", verdict: data.approve ? "APPROVE" : "REJECT",
      assurance_level: "A1", risk: last.risk, checks: last.checks, authority_diff: last.authority_diff, reason: data.reason, decided_by: context.userId,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
