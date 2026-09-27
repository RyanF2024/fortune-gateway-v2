// Feedback API: thumbs up/down and corrected answers on a run, scoped to the calling API key.
import { z } from "zod";
import { authenticate, errorResponse, newTraceId } from "./common.server";

const Body = z.object({
  task_id: z.string().uuid(),
  rating: z.union([z.literal("up"), z.literal("down"), z.literal(1), z.literal(-1)]),
  correction: z.string().max(20000).optional(),
  comment: z.string().max(2000).optional(),
});

export async function handleFeedback(request: Request) {
  const traceId = newTraceId();
  const auth = await authenticate(request, traceId);
  if (auth instanceof Response) return auth;
  const { db, key, rateHeaders } = auth;
  let parsed;
  try { parsed = Body.safeParse(await request.json()); } catch { parsed = null; }
  if (!parsed?.success) return errorResponse(400, "INVALID_REQUEST", "Body must be { task_id, rating: 'up'|'down', correction?, comment? }", traceId, undefined, rateHeaders);
  const b = parsed.data;
  const { data: task } = await db.from("ai_tasks").select("id, organization_id, application_id, agent_id, metadata").eq("id", b.task_id).maybeSingle();
  if (!task || task.organization_id !== key.organization_id || (key.application_id && key.application_id !== task.application_id))
    return errorResponse(404, "TASK_NOT_FOUND", "No run with that id for this API key.", traceId, undefined, rateHeaders);
  const { data, error } = await db.from("run_feedback").insert({
    organization_id: task.organization_id, task_id: task.id, agent_id: task.agent_id,
    agent_version_id: ((task.metadata as any)?.agent_version_id as string | undefined) ?? null,
    rating: b.rating === "up" || b.rating === 1 ? 1 : -1, correction: b.correction ?? null, comment: b.comment ?? null,
    source: "API", api_key_id: key.key_id,
  }).select("id, created_at").single();
  if (error) { console.error("[feedback] insert failed", traceId, error); return errorResponse(503, "FEEDBACK_UNAVAILABLE", "Could not record feedback; try again shortly.", traceId, undefined, rateHeaders); }
  return new Response(JSON.stringify({ trace_id: traceId, feedback_id: data.id, task_id: task.id, recorded_at: data.created_at }), { status: 201, headers: { "Content-Type": "application/json", "X-Trace-Id": traceId, ...rateHeaders } });
}
