import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildRunExperience } from "./build";
import { runAssureActionSchema, runAcceptActionSchema, validateSpec, type ValidationResult } from "./contracts";

/** Read-only. Data is fetched as the caller under RLS; only the validated, minimised spec is returned. */
export const getRunExperience = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ taskId: z.string().uuid() }).strict().parse(i))
  .handler(async ({ data, context }): Promise<ValidationResult | { ok: false; state: "UNAVAILABLE"; reason: string }> => {
    const db = context.supabase;
    const { data: task, error } = await db.from("ai_tasks").select("id, organization_id, agent_id, metadata, status, output, error_code, cost_amount, latency_ms, input_tokens, output_tokens").eq("id", data.taskId).maybeSingle();
    if (error || !task) return { ok: false, state: "UNAVAILABLE", reason: "RESULT_UNAVAILABLE" };
    const [ex, ev] = await Promise.all([
      db.from("ai_executions").select("attempt_number, status, error_code, latency_ms, total_tokens, actual_cost, dispatch_evidence").eq("task_id", task.id).order("attempt_number").limit(200),
      db.from("outcome_evaluations").select("definition_key, definition_version, method, status, conclusion, dimensions").eq("task_id", task.id).limit(100),
    ]);
    if (ex.error || ev.error) return { ok: false, state: "UNAVAILABLE", reason: "EVIDENCE_UNAVAILABLE" };
    const { inspectRunAssure, inspectRunAccept } = await import("./actions.server");
    const [action, acceptAction] = await Promise.all([inspectRunAssure(db, task), inspectRunAccept(db, task)]);
    const spec = buildRunExperience(task as any, (ex.data ?? []) as any, (ev.data ?? []) as any);
    spec.blocks.push({ kind: "action", action: "assure.check_run_version", actionVersion: 1, availability: action.available ? "AVAILABLE" : "BLOCKED", reason: action.reason, versionId: action.binding?.versionId ?? null, versionNumber: action.versionNumber, decision: action.decision });
    spec.blocks.push(acceptAction);
    return validateSpec(spec);
  });

export const submitRunReviewRequest = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i) => runAcceptActionSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { executeRunAccept } = await import("./actions.server");
    return executeRunAccept(context.supabase, data.taskId);
  });

/** Only this statically bound command is accepted; arbitrary handlers and version ids are rejected. */
export const checkRunAgentVersion = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i) => runAssureActionSchema.parse(i))
  .handler(async ({ data, context }) => {
    const { executeRunAssure } = await import("./actions.server");
    return executeRunAssure(context.supabase, context.userId, data.taskId);
  });
