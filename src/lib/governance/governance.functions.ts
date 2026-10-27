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
