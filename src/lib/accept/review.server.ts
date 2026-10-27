import { z } from "zod";

const resultSchema = z.object({ requestId: z.string().uuid(), versionId: z.string().uuid(), status: z.string().max(40), reused: z.boolean() }).strict();

/** The database resolves identity, checks current evidence and serializes submission under RLS. */
export async function submitRunAcceptReview(caller: any, taskId: string) {
  const { data, error } = await caller.rpc("submit_run_accept_review", { _task_id: taskId });
  if (error) throw new Error(error.message || "The review request could not be submitted.");
  return resultSchema.parse(data);
}