import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { evaluateBinaryFeedback, evaluateTechnical, TECHNICAL_DEFINITION } from "./evaluate";

/** Records deterministic and human-rating evaluations for one task. Idempotent; never re-runs the task. */
export const evaluateTaskOutcome = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ taskId: z.string().uuid() }).strict().parse(i))
  .handler(async ({ data, context }) => {
    const db = context.supabase;
    const { data: task, error } = await db.from("ai_tasks").select("id, organization_id, status, output, error_code").eq("id", data.taskId).maybeSingle();
    if (error || !task) throw new Error("Run not found.");
    const { data: last } = await db.from("ai_executions").select("id").eq("task_id", task.id).order("attempt_number", { ascending: false }).limit(1).maybeSingle();
    const rows: any[] = [];
    const tech = evaluateTechnical(task as any);
    rows.push({ definition_key: TECHNICAL_DEFINITION.key, definition_version: TECHNICAL_DEFINITION.version, method: "DETERMINISTIC", status: tech.status, conclusion: tech.conclusion,
      dimensions: tech.dimensions, provenance: { source: "ai_tasks", task_status: task.status }, idempotency_key: `technical@1:${task.id}:${task.status}` });
    const { data: fb } = await db.from("run_feedback").select("id, rating").eq("task_id", task.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (fb?.rating) {
      const h = evaluateBinaryFeedback(fb.rating);
      rows.push({ definition_key: "human_feedback", definition_version: 2, method: "HUMAN", status: "COMPLETED", conclusion: h.conclusion, dimensions: h.dimensions,
        provenance: { source: "run_feedback", feedback_id: fb.id, scale: "BINARY_UP_DOWN" }, idempotency_key: `human_feedback@2:${fb.id}` });
    }
    let recorded = 0;
    for (const r of rows) {
      const { error: insErr } = await db.from("outcome_evaluations").insert({ ...r, organization_id: task.organization_id, task_id: task.id, execution_id: last?.id ?? null, created_by: context.userId });
      if (!insErr) recorded++;
      else if (insErr.code !== "23505") throw new Error(insErr.code === "42501" ? "Developer role required to record evaluations." : "Could not record evaluation.");
    }
    return { recorded };
  });
