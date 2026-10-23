/** Approval probes and provider/model health expire after 24 hours; node heartbeats remain short-lived. */
export const APPROVAL_MAX_AGE_SECONDS = 24 * 60 * 60;
export function freshEvidence(value: string | null, seconds: number, now = Date.now()): boolean {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time <= now && now - time <= seconds * 1000;
}