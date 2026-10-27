import { z } from "zod";

export const STATES = ["DISABLED", "SHADOW", "CANARY", "EXPANDED", "PAUSED", "ROLLED_BACK"] as const;
export type CutoverState = (typeof STATES)[number];
export const rolloutConfigSchema = z.object({
  name: z.string().trim().min(1).max(100), allowed_target_ids: z.array(z.string().uuid()).min(1).max(100),
  traffic_percent: z.number().int().min(0).max(100), max_requests: z.number().int().min(1).max(100000),
  max_spend_usd: z.number().finite().positive(), window_hours: z.number().int().min(1).max(720),
  min_samples: z.number().int().min(1).max(10000), max_failure_rate: z.number().min(0).max(1),
  max_fallback_rate: z.number().min(0).max(1), max_p95_latency_ms: z.number().int().positive(),
  max_avg_cost_usd: z.number().nonnegative().nullable(),
}).strict();
export type RolloutConfig = z.infer<typeof rolloutConfigSchema>;
export type Rollout = RolloutConfig & { id: string; organization_id: string; application_id: string; agent_id: string | null; state: CutoverState; version: number; requests_used: number; spend_used_usd: number; observation_started_at: string | null };
export const transitions: Record<CutoverState, CutoverState[]> = {
  DISABLED: ["SHADOW", "CANARY"], SHADOW: ["CANARY", "DISABLED"], CANARY: ["EXPANDED", "PAUSED", "ROLLED_BACK"],
  EXPANDED: ["PAUSED", "ROLLED_BACK"], PAUSED: ["CANARY", "ROLLED_BACK", "DISABLED"], ROLLED_BACK: ["DISABLED", "SHADOW"],
};
export const canTransition = (from: CutoverState, to: CutoverState) => transitions[from].includes(to);
/** SHA-256, with unambiguous tuple encoding; stable across workers and retries. */
export async function cohortBucket(org: string, rollout: string, agent: string | null, subject: string): Promise<number> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([org, rollout, agent, subject])));
  return new DataView(digest).getUint32(0) % 10000;
}
export function admitCutover(enabled: boolean, rollout: Rollout | null, scope: { org: string; app: string; agent: string | null }, bucket: number): boolean {
  return enabled && !!rollout && rollout.organization_id === scope.org && rollout.application_id === scope.app &&
    (rollout.agent_id === null || rollout.agent_id === scope.agent) && rolloutConfigSchema.safeParse(rollout).success === false &&
    // Parse just configuration (the stored record has additional identity/telemetry fields).
    validConfig(rollout) && ["CANARY", "EXPANDED"].includes(rollout.state) && bucket >= 0 && bucket < rollout.traffic_percent * 100 &&
    rollout.requests_used < rollout.max_requests && rollout.spend_used_usd < rollout.max_spend_usd;
}
function validConfig(r: Rollout) {
  const { name, allowed_target_ids, traffic_percent, max_requests, max_spend_usd, window_hours, min_samples, max_failure_rate, max_fallback_rate, max_p95_latency_ms, max_avg_cost_usd } = r;
  return rolloutConfigSchema.safeParse({ name, allowed_target_ids, traffic_percent, max_requests, max_spend_usd, window_hours, min_samples, max_failure_rate, max_fallback_rate, max_p95_latency_ms, max_avg_cost_usd }).success;
}
export type CutoverMetrics = { attempted: number; succeeded: number; failed: number; timed_out: number; pending: number; rejected: number; fallback_rate: number; failure_rate: number; p95_latency_ms: number | null; avg_cost_usd: number | null; actual_cost_usd: number; estimated_cost_usd: number; unknown_cost: number; baseline_samples: number; comparable_samples: number; samples: number; last_sample_at: string | null };
export function breachedThresholds(r: RolloutConfig, m: CutoverMetrics): string[] {
  const reasons: string[] = [];
  if (m.rejected) reasons.push("POLICY_OR_ADMISSION_REJECTION");
  if (m.unknown_cost) reasons.push("UNKNOWN_COST");
  if (m.samples >= r.min_samples) {
    if (m.failure_rate > r.max_failure_rate) reasons.push("FAILURE_RATE");
    if (m.fallback_rate > r.max_fallback_rate) reasons.push("FALLBACK_RATE");
    if (m.p95_latency_ms !== null && m.p95_latency_ms > r.max_p95_latency_ms) reasons.push("LATENCY");
    if (r.max_avg_cost_usd !== null && m.avg_cost_usd !== null && m.avg_cost_usd > r.max_avg_cost_usd) reasons.push("COST");
  }
  return reasons;
}
export function compareBaseline(m: CutoverMetrics, min: number) {
  return m.baseline_samples >= min && m.comparable_samples >= min ? "COMPARABLE" : "INSUFFICIENT EVIDENCE";
}
export function expansionGate(r: Rollout, m: CutoverMetrics, checkedAt: string, now = Date.now()): string[] {
  const reasons = breachedThresholds(r, m);
  if (r.state !== "CANARY") reasons.push("NOT_CANARY");
  if (!Number.isFinite(Date.parse(checkedAt)) || now - Date.parse(checkedAt) > 300000 || Date.parse(checkedAt) > now) reasons.push("STALE_EVIDENCE");
  if (!r.observation_started_at || now - Date.parse(r.observation_started_at) < r.window_hours * 3600000) reasons.push("OBSERVATION_WINDOW");
  if (m.samples < r.min_samples || compareBaseline(m, r.min_samples) !== "COMPARABLE") reasons.push("INSUFFICIENT_EVIDENCE");
  if (m.pending || m.p95_latency_ms === null || m.avg_cost_usd === null) reasons.push("INCOMPLETE_EVIDENCE");
  if (!m.last_sample_at || now - Date.parse(m.last_sample_at) > r.window_hours * 3600000) reasons.push("STALE_SAMPLES");
  return reasons;
}