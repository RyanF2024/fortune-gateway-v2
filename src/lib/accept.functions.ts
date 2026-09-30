// ACCEPT: deterministic acceptance decisions. Reads/writes via service role after role checks; decisions are immutable.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { evaluateAcceptance, STATUS_FOR } from "@/lib/accept/engine";

const sha = async (v: unknown) => {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(v)));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
};
const OPEN = ["SUBMITTED", "NEEDS_EVIDENCE", "EXPIRED", "HUMAN_REVIEW", "APPROVED"];

async function role(sb: any, org: string, min: string) {
  const { data } = await sb.rpc("has_org_role", { _org: org, _min: min });
  return !!data;
}

async function record(db: any, req: { id: string; organization_id: string }, row: Record<string, unknown>) {
  const { data, error } = await db.from("accept_decisions").insert({ organization_id: req.organization_id, request_id: req.id, ...row }).select("id").single();
  if (error) throw new Error(error.message);
  await db.from("accept_requests").update({ status: STATUS_FOR[row["outcome"] as string], status_reason: row["reason"], latest_decision_id: data.id, updated_at: new Date().toISOString() }).eq("id", req.id);
  return data.id as string;
}

/** Run the 10 acceptance checks on a request and record an immutable decision. */
export const evaluateAcceptRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ requestId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: req } = await context.supabase.from("accept_requests").select("*").eq("id", data.requestId).maybeSingle();
    if (!req) throw new Error("Request not found");
    if (!(await role(context.supabase, req.organization_id, "DEVELOPER"))) throw new Error("You need developer rights for this");
    if (!OPEN.includes(req.status)) throw new Error(`Request is ${req.status}; submit a new one instead.`);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

    const [{ data: version }, { data: cand }, { data: pols }, { data: reqRole }] = await Promise.all([
      db.from("agent_versions").select("id, agent_id, parent_version_id, tool_slugs, system_prompt, model_identifier, reasoning_effort, cache_enabled").eq("id", req.version_id).maybeSingle(),
      req.candidate_id ? db.from("improvement_candidates").select("agent_id, saved_version_id").eq("id", req.candidate_id).maybeSingle() : Promise.resolve({ data: null }),
      db.from("accept_policies").select("*").eq("organization_id", req.organization_id).eq("risk_class", req.risk_class).eq("status", "ACTIVE").order("created_at", { ascending: false }).limit(1),
      db.from("organization_members").select("role").eq("organization_id", req.organization_id).eq("user_id", req.requested_by).eq("status", "ACTIVE").maybeSingle(),
    ]);
    const { data: parent } = version?.parent_version_id ? await db.from("agent_versions").select("tool_slugs").eq("id", version.parent_version_id).maybeSingle() : { data: null };
    const perf = req.candidate_id ? (await db.from("acceptance_decisions").select("id, verdict, created_at").eq("candidate_id", req.candidate_id).eq("kind", "EVALUATION").order("created_at", { ascending: false }).limit(1)).data?.[0] ?? null : null;
    const orFilter = req.candidate_id ? `version_id.eq.${req.version_id},candidate_id.eq.${req.candidate_id}` : `version_id.eq.${req.version_id}`;
    const assure = (await db.from("assure_decisions").select("id, verdict, assurance_level, created_at").eq("organization_id", req.organization_id).or(orFilter).order("created_at", { ascending: false }).limit(1)).data?.[0] ?? null;
    const policy = pols?.[0] ?? null;
    const { data: limits } = await db.from("accept_agent_limits").select("max_traffic_percent, allowed_modes, max_permits_per_day, frozen").eq("agent_id", req.agent_id).maybeSingle();
    const { count: permitsLast24h } = await db.from("accept_permits").select("id", { count: "exact", head: true }).eq("agent_id", req.agent_id).gte("issued_at", new Date(Date.now() - 864e5).toISOString());
    const RANK: Record<string, number> = { VIEWER: 0, OPERATOR: 1, DEVELOPER: 2, ADMIN: 3, ORG_OWNER: 4, PLATFORM_OWNER: 5 };

    const r = evaluateAcceptance({
      now: Date.now(), request: req, requesterRoleOk: (RANK[reqRole?.role ?? "VIEWER"] ?? 0) >= 2,
      version, parentTools: parent?.tool_slugs ?? null, candidate: cand, policy,
      performance: perf, assurance: assure, limits, permitsLast24h: permitsLast24h ?? 0,
    });
    const artifact_hash = version ? await sha({ p: version.system_prompt, m: version.model_identifier, e: version.reasoning_effort, c: version.cache_enabled, t: version.tool_slugs }) : null;
    const evidence = [
      perf && { type: "PERFORMANCE", ref: perf.id, verdict: perf.verdict, at: perf.created_at },
      assure && { type: "ASSURANCE", ref: assure.id, verdict: assure.verdict, level: assure.assurance_level, at: assure.created_at },
    ].filter(Boolean);
    const manifest_hash = await sha({ version: req.version_id, artifact_hash, policy: policy?.id, policy_version: policy?.version, evidence });
    const id = await record(db, req, {
      outcome: r.outcome, kind: "ENGINE", policy_id: policy?.id ?? null, policy_version: policy?.version ?? null,
      artifact_hash, manifest_hash, checks: r.checks, evidence, reason: r.reason, decided_by: context.userId,
    });

    // A newer approval for the same agent supersedes older approved requests.
    if (r.outcome === "APPROVE") {
      const { data: older } = await db.from("accept_requests").select("id, organization_id").eq("agent_id", req.agent_id).eq("status", "APPROVED").neq("id", req.id);
      for (const o of older ?? []) await record(db, o, { outcome: "SUPERSEDED", kind: "SYSTEM", reason: "A newer change request for this agent was approved.", decided_by: context.userId });
    }
    return { id, outcome: r.outcome };
  });

/** Requester (or an admin) withdraws an open request. */
export const cancelAcceptRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ requestId: z.string().uuid(), note: z.string().max(500).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: req } = await context.supabase.from("accept_requests").select("id, organization_id, status, requested_by").eq("id", data.requestId).maybeSingle();
    if (!req) throw new Error("Request not found");
    if (req.requested_by !== context.userId && !(await role(context.supabase, req.organization_id, "ADMIN"))) throw new Error("Only the requester or an admin can cancel");
    if (!OPEN.includes(req.status)) throw new Error(`Request is already ${req.status}`);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    await record(db, req, { outcome: "CANCELLED", kind: "REQUESTER", reason: data.note || "Cancelled.", decided_by: context.userId });
    return { ok: true };
  });

const RANK: Record<string, number> = { VIEWER: 0, OPERATOR: 1, DEVELOPER: 2, ADMIN: 3, ORG_OWNER: 4, PLATFORM_OWNER: 5 };

/** A person approves or rejects a request waiting for human review. Nobody may approve their own change. */
export const decideAcceptApproval = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ requestId: z.string().uuid(), vote: z.enum(["APPROVE", "REJECT"]), note: z.string().max(1000).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: req } = await context.supabase.from("accept_requests").select("*").eq("id", data.requestId).maybeSingle();
    if (!req) throw new Error("Request not found");
    if (req.status !== "HUMAN_REVIEW") throw new Error(`Request is ${req.status}; only requests waiting for human review can be approved.`);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [{ data: me }, { data: version }, { data: dec }] = await Promise.all([
      db.from("organization_members").select("role").eq("organization_id", req.organization_id).eq("user_id", context.userId).eq("status", "ACTIVE").maybeSingle(),
      db.from("agent_versions").select("created_by").eq("id", req.version_id).maybeSingle(),
      db.from("accept_decisions").select("*").eq("id", req.latest_decision_id!).maybeSingle(),
    ]);
    if (!me) throw new Error("You are not a member of this organisation");
    if (req.requested_by === context.userId) throw new Error("You asked for this change, so you can't approve or reject it.");
    if (version?.created_by && version.created_by === context.userId) throw new Error("You wrote this version, so you can't approve or reject it.");
    if (!dec || dec.outcome !== "MANUAL_REVIEW") throw new Error("No review decision to approve; re-run the checks.");
    const { data: policy } = dec.policy_id ? await db.from("accept_policies").select("required_roles, dual_approval").eq("id", dec.policy_id).maybeSingle() : { data: null };
    const roles: string[] = policy?.required_roles?.length ? policy.required_roles : ["ADMIN"];
    const minRank = Math.min(...roles.map((r) => RANK[r] ?? 3));
    if ((RANK[me.role] ?? 0) < minRank) throw new Error(`Approval needs role ${roles.join(" or ")}; you are ${me.role}.`);
    const { error } = await db.from("accept_approvals").insert({
      organization_id: req.organization_id, request_id: req.id, decision_id: dec.id, manifest_hash: dec.manifest_hash,
      approver_id: context.userId, approver_role: me.role, vote: data.vote, note: data.note ?? "",
    });
    if (error) throw new Error(error.code === "23505" ? "You've already voted on this request." : error.message);

    if (data.vote === "REJECT") {
      await record(db, req, { outcome: "REJECT", kind: "HUMAN", policy_id: dec.policy_id, policy_version: dec.policy_version, artifact_hash: dec.artifact_hash, manifest_hash: dec.manifest_hash, reason: `Rejected by a ${me.role.toLowerCase()}${data.note ? `: ${data.note}` : "."}`, decided_by: context.userId });
      return { outcome: "REJECT" };
    }
    const needed = policy?.dual_approval ? 2 : 1;
    const { data: votes } = await db.from("accept_approvals").select("approver_id").eq("decision_id", dec.id).eq("vote", "APPROVE");
    const count = new Set((votes ?? []).map((v) => v.approver_id)).size;
    if (count < needed) return { outcome: "WAITING", count, needed };
    await record(db, req, { outcome: "APPROVE", kind: "HUMAN", policy_id: dec.policy_id, policy_version: dec.policy_version, artifact_hash: dec.artifact_hash, manifest_hash: dec.manifest_hash, checks: dec.checks, evidence: dec.evidence, reason: `Approved by ${count} ${count === 1 ? "person" : "people"} (needed ${needed}).`, decided_by: context.userId });
    const { data: older } = await db.from("accept_requests").select("id, organization_id").eq("agent_id", req.agent_id).eq("status", "APPROVED").neq("id", req.id);
    for (const o of older ?? []) await record(db, o, { outcome: "SUPERSEDED", kind: "SYSTEM", reason: "A newer change request for this agent was approved.", decided_by: context.userId });
    return { outcome: "APPROVE", count, needed };
  });

/** Withdraw an approval. Needs less authority than approving (OPERATOR+). */
export const revokeAcceptRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ requestId: z.string().uuid(), reason: z.string().min(3).max(1000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: req } = await context.supabase.from("accept_requests").select("id, organization_id, status").eq("id", data.requestId).maybeSingle();
    if (!req) throw new Error("Request not found");
    if (!(await role(context.supabase, req.organization_id, "OPERATOR"))) throw new Error("You need operator rights to revoke");
    if (!["APPROVED", "HUMAN_REVIEW"].includes(req.status)) throw new Error(`Request is ${req.status}; nothing to revoke.`);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    await record(db, req, { outcome: "REVOKED", kind: "HUMAN", reason: `Revoked: ${data.reason}`, decided_by: context.userId });
    return { ok: true };
  });
