import { z } from "zod";

// Authoritative only when loaded from the existing ADMIN-authored execution policy.
export const hybridSafetySchema = z.object({
  version: z.literal(1), input_contract: z.literal("SUPPLIED_MESSAGES_ONLY"),
  data_target_ids: z.array(z.string().uuid()).min(1).max(16),
  allow_external_transfer: z.boolean(),
  // Recovery remains explicitly prohibited until a verified remote reconciliation contract exists.
  max_attempts: z.literal(1), max_fallbacks: z.literal(0),
  deadline_ms: z.number().int().min(1000).max(120000),
}).strict();
export type HybridSafety = z.infer<typeof hybridSafetySchema>;

export function destinationAllowed(safety: HybridSafety, mode: string, target: { id: string; kind: string }): boolean {
  return safety.data_target_ids.includes(target.id) &&
    (target.kind === "NODE" || (target.kind === "MANAGED" && mode !== "LOCAL_ONLY" && safety.allow_external_transfer));
}
export function exposureReservation(rates: { input: number | null; output: number | null }, inputCeiling: number, outputCeiling: number): number | null {
  if (rates.input === null || rates.output === null || !Number.isFinite(rates.input) || !Number.isFinite(rates.output) || rates.input < 0 || rates.output < 0 || !Number.isSafeInteger(inputCeiling) || inputCeiling < 1 || !Number.isSafeInteger(outputCeiling) || outputCeiling < 1) return null;
  const cost = (inputCeiling * rates.input + outputCeiling * rates.output) / 1000000;
  return Number.isFinite(cost) ? cost : null;
}
export function remainingDeadline(deadline: number, now = Date.now()): number { return Math.max(0, deadline - now); }
export function failureAction(_code: string, _retryable: boolean): "stop" {
  // A hint or HTTP status is not proof that a remote operation did not run.
  return "stop";
}
export function canResumeAfterOutput(delivered: boolean): boolean { return !delivered; }