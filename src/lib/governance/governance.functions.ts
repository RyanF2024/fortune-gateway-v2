import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { reconstructDecision, type Reconstruction } from "./reconstruct";

/** Read-only decision evidence for one run, read as the caller under RLS. Never writes, never grants authority. */
export const getDecisionEvidence = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ taskId: z.string().uuid() }).strict().parse(i))
  .handler(async ({ data, context }): Promise<Reconstruction | { unavailable: string }> => {
    const db = context.supabase;
    const { data: task, error } = await db.from("ai_tasks").select("id, created_at, status, agent_id, api_key_id, application_id, selected_model_id, fabric_policy_id, metadata").eq("id", data.taskId).maybeSingle();
    if (error || !task) return { unavailable: "Run not found, or you don't have access." };
    const meta = (task.metadata ?? {}) as Record<string, unknown>;
    const versionId = typeof meta["agent_version_id"] === "string" ? meta["agent_version_id"] as string : null;
    const [dec, att, evals, events] = await Promise.all([
      db.from("routing_decisions").select("id, rule, reason, selected_model_id, execution_policy_id, execution_target_id, dispatched_target_id, created_at").eq("task_id", task.id).order("created_at").limit(10),
      db.from("ai_executions").select("id, attempt_number, status, model_id, execution_target_id, parent_execution_id, routing_decision_id, dispatch_evidence").eq("task_id", task.id).order("attempt_number").limit(50),
      db.from("outcome_evaluations").select("definition_key, definition_version, method, status, conclusion, dimensions").eq("task_id", task.id).limit(100),
      db.from("execution_events").select("id", { count: "exact", head: true }).eq("task_id", task.id),
    ]);
    if (dec.error || att.error || evals.error || events.error) return { unavailable: "Some evidence couldn't be read, so no reconstruction is shown." };
    const ev = (x: unknown) => (x && typeof x === "object" ? x as Record<string, unknown> : {});
    const permitIds = [...new Set((att.data ?? []).map((a) => ev(a.dispatch_evidence)["permit_id"]).filter((x): x is string => typeof x === "string"))].slice(0, 10);
    const policyIds = [...new Set([task.fabric_policy_id, ...(dec.data ?? []).map((d) => d.execution_policy_id), ...(att.data ?? []).map((a) => ev(a.dispatch_evidence)["policy_id"])].filter((x): x is string => typeof x === "string"))].slice(0, 10);
    const [version, agent, permits, policies, assure] = await Promise.all([
      versionId ? db.from("agent_versions").select("id, agent_id, version_number").eq("id", versionId).maybeSingle() : Promise.resolve({ data: null, error: null }),
      task.agent_id ? db.from("agents").select("active_version_id").eq("id", task.agent_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      permitIds.length ? db.from("accept_permits").select("id, agent_id, version_id, issued_at, expires_at, revoked_at, deployment_mode").in("id", permitIds) : Promise.resolve({ data: [], error: null }),
      policyIds.length ? db.from("execution_policies").select("id, version, active").in("id", policyIds) : Promise.resolve({ data: [], error: null }),
      versionId ? db.from("assure_decisions").select("verdict, created_at, version_id").eq("version_id", versionId).order("created_at", { ascending: false }).limit(50) : Promise.resolve({ data: [], error: null }),
    ]);
    if (version.error || agent.error || permits.error || policies.error || assure.error) return { unavailable: "Some evidence couldn't be read, so no reconstruction is shown." };
    return reconstructDecision({ task: task as any, decisions: (dec.data ?? []) as any, attempts: (att.data ?? []) as any, version: version.data as any, activeVersionId: (agent.data as any)?.active_version_id ?? null,
      permits: (permits.data ?? []) as any, policies: (policies.data ?? []) as any, assure: (assure.data ?? []) as any, evals: (evals.data ?? []) as any, eventCount: events.count ?? 0, now: new Date().toISOString() });
  });

const orgInput = (i: unknown) => z.object({ orgId: z.string().uuid() }).strict().parse(i);
async function member(db: any, orgId: string) {
  const { data } = await db.rpc("is_org_member", { _org: orgId });
  if (!data) throw new Error("You're not a member of this organisation");
}

/** Governance overview: counts and lists derived only from canonical records readable by the caller. */
export const getGovernanceOverview = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator(orgInput)
  .handler(async ({ data, context }) => {
    const db = context.supabase; await member(db, data.orgId);
    const { PENDING_ACCEPT, RULE_ENTITIES, RULE_LABEL, ruleChanges } = await import("./overview");
    const week = new Date(Date.now() - 7 * 864e5).toISOString(), month = new Date(Date.now() - 30 * 864e5).toISOString();
    const [pending, failed, assure, audit, admin, alerts] = await Promise.all([
      db.from("accept_requests").select("id, status, change_class, risk_class, requested_traffic_percent, created_at", { count: "exact" }).eq("organization_id", data.orgId).in("status", [...PENDING_ACCEPT]).order("created_at", { ascending: false }).limit(20),
      db.from("ai_tasks").select("id, status, error_code, created_at", { count: "exact" }).eq("organization_id", data.orgId).in("status", ["FAILED", "TIMEOUT"]).gte("created_at", week).order("created_at", { ascending: false }).limit(20),
      db.from("assure_decisions").select("id, verdict, agent_id, version_id, reason, created_at", { count: "exact" }).eq("organization_id", data.orgId).in("verdict", ["REJECT", "BLOCK"]).gte("created_at", week).order("created_at", { ascending: false }).limit(20),
      db.from("audit_events").select("id, created_at, entity_type, entity_id, action, previous_state, new_state").eq("organization_id", data.orgId).in("entity_type", [...RULE_ENTITIES]).gte("created_at", month).order("created_at", { ascending: false }).limit(30),
      db.rpc("has_org_role", { _org: data.orgId, _min: "ADMIN" }),
      db.from("governance_alerts").select("id, created_at, rule_kind, rule_id, action, from_version, to_version, pending_request_ids, failed_task_ids").eq("organization_id", data.orgId).gte("created_at", month).order("created_at", { ascending: false }).limit(20),
    ]);
    type Row = Record<string, string | number | null>;
    const part = (r: { data: unknown[] | null; error: unknown; count?: number | null }) => r.error ? { state: "UNAVAILABLE" as const, count: null, rows: [] as Row[] } : { state: "OK" as const, count: r.count ?? (r.data ?? []).length, rows: (r.data ?? []) as Row[] };
    return {
      generatedAt: new Date().toISOString(),
      pending: part(pending as any), failedRuns: part(failed as any), assureFailures: part(assure as any),
      alerts: admin.data ? (alerts.error ? { state: "UNAVAILABLE" as const, rows: [] } : { state: "OK" as const, rows: (alerts.data ?? []).map((a: any) => ({
        id: a.id as string, at: a.created_at as string, kind: RULE_LABEL[a.rule_kind] ?? a.rule_kind, action: a.action as string, fromVersion: a.from_version as number | null, toVersion: a.to_version as number | null,
        pendingIds: (a.pending_request_ids ?? []) as string[], failedIds: (a.failed_task_ids ?? []) as string[] })) }) : { state: "ADMIN_ONLY" as const, rows: [] },
      ruleChanges: admin.data ? (audit.error ? { state: "UNAVAILABLE" as const, rows: [] } : { state: "OK" as const, rows: ruleChanges((audit.data ?? []) as any) }) : { state: "ADMIN_ONLY" as const, rows: [] },
    };
  });

/** Runs whose attempts recorded an ACCEPT permit, with the rule versions recorded when they ran. */
export const getPermittedRuns = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator(orgInput)
  .handler(async ({ data, context }) => {
    const db = context.supabase; await member(db, data.orgId);
    const att = await db.from("ai_executions").select("task_id, attempt_number, status, created_at, dispatch_evidence").eq("organization_id", data.orgId).not("dispatch_evidence->>permit_id", "is", null).order("created_at", { ascending: false }).limit(300);
    if (att.error) return { state: "UNAVAILABLE" as const, rows: [], generatedAt: new Date().toISOString() };
    const ev = (x: unknown) => (x && typeof x === "object" ? x as Record<string, unknown> : {});
    const permitIds = [...new Set((att.data ?? []).map((a) => ev(a.dispatch_evidence)["permit_id"]).filter((x): x is string => typeof x === "string"))];
    const execIds = [...new Set((att.data ?? []).map((a) => ev(a.dispatch_evidence)["policy_id"]).filter((x): x is string => typeof x === "string"))];
    const permits = permitIds.length ? await db.from("accept_permits").select("id, version_id, agent_id, issued_at, expires_at, revoked_at, deployment_mode, decision_id").in("id", permitIds) : { data: [], error: null };
    const decIds = [...new Set((permits.data ?? []).map((p: any) => p.decision_id).filter(Boolean))] as string[];
    const [decisions, execPolicies] = await Promise.all([
      decIds.length ? db.from("accept_decisions").select("id, policy_id, policy_version").in("id", decIds) : Promise.resolve({ data: [], error: null }),
      execIds.length ? db.from("execution_policies").select("id, version, active").in("id", execIds) : Promise.resolve({ data: [], error: null }),
    ]);
    const apIds = [...new Set((decisions.data ?? []).map((d: any) => d.policy_id).filter(Boolean))] as string[];
    const acceptPolicies = apIds.length ? await db.from("accept_policies").select("id, version, status").in("id", apIds) : { data: [], error: null };
    if (permits.error || decisions.error || execPolicies.error || acceptPolicies.error) return { state: "UNAVAILABLE" as const, rows: [], generatedAt: new Date().toISOString() };
    const { permittedRuns } = await import("./overview");
    return { state: "OK" as const, generatedAt: new Date().toISOString(), rows: permittedRuns({ attempts: (att.data ?? []) as any, permits: (permits.data ?? []) as any, decisions: (decisions.data ?? []) as any, execPolicies: (execPolicies.data ?? []) as any, acceptPolicies: (acceptPolicies.data ?? []) as any }) };
  });
