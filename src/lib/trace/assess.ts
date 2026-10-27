// Deterministic trace evidence assessment. Missing evidence is never treated as proof.
export const TRACE_EVENT_LIMIT = 500;

export type EvidenceState = "VERIFIED" | "CONDITIONAL" | "UNTESTED" | "INSUFFICIENT_EVIDENCE" | "BLOCKED";
export type TraceEvent = { sequence_number: number; event_type: string; execution_id: string | null; producer?: string | null; payload?: unknown };
export type TraceAttempt = { id: string; attempt_number: number; status: string; actual_cost?: number | string | null };
export type TraceTask = { status: string; cost_amount?: number | string | null; error_code?: string | null };
export type Stage = { key: string; label: string; state: EvidenceState; note: string };

const TERMINAL = ["COMPLETED", "FAILED", "TIMEOUT", "CANCELLED"];
const SAFE_KEYS = ["code", "attempt", "model", "status", "assembly_id", "supplied", "ttl_seconds", "delay_ms", "after", "application", "agent", "version", "remote_stop_confirmed", "stage", "request_mode"];

/** Allowlisted, bounded metadata only — raw prompts, outputs and tool arguments never shown. */
export function safePayload(p: unknown): Record<string, unknown> {
  if (!p || typeof p !== "object") return {};
  const out: Record<string, unknown> = {};
  for (const k of SAFE_KEYS) {
    const v = (p as Record<string, unknown>)[k];
    if (v === undefined || v === null) continue;
    out[k] = typeof v === "string" ? v.slice(0, 120) : typeof v === "number" || typeof v === "boolean" ? v : "[omitted]";
  }
  return out;
}

export function sequenceGaps(events: TraceEvent[]): number[] {
  const s = [...new Set(events.map((e) => e.sequence_number))].sort((a, b) => a - b);
  const gaps: number[] = [];
  for (let i = 1; i <= (s.at(-1) ?? 0); i++) if (!s.includes(i)) gaps.push(i);
  return gaps;
}

export function assessTrace(task: TraceTask, attempts: TraceAttempt[], events: TraceEvent[], opts: { truncated?: boolean; routing?: boolean } = {}): Stage[] {
  const types = new Set(events.map((e) => e.event_type));
  const gaps = sequenceGaps(events);
  const terminal = TERMINAL.includes(task.status);
  const has = (t: string) => types.has(t);
  const stages: Stage[] = [];

  stages.push({ key: "ordering", label: "Record ordering", state: opts.truncated ? "INSUFFICIENT_EVIDENCE" : gaps.length ? "CONDITIONAL" : events.length ? "VERIFIED" : "INSUFFICIENT_EVIDENCE",
    note: opts.truncated ? `Only the first ${TRACE_EVENT_LIMIT} records loaded.` : gaps.length ? `Missing sequence numbers: ${gaps.slice(0, 10).join(", ")}.` : events.length ? "Contiguous sequence." : "No step records." });
  stages.push({ key: "plan", label: "Routing plan", state: opts.routing ? "VERIFIED" : "INSUFFICIENT_EVIDENCE", note: opts.routing ? "Routing decision recorded. A plan is not proof of sending." : "No routing decision recorded." });

  const started = events.filter((e) => e.event_type === "EXECUTION_STARTED");
  const unlinked = started.filter((e) => !e.execution_id || !attempts.some((a) => a.id === e.execution_id));
  stages.push({ key: "attempts", label: "Attempts", state: attempts.length === 0 ? "INSUFFICIENT_EVIDENCE" : unlinked.length || started.length < attempts.length ? "CONDITIONAL" : "VERIFIED",
    note: attempts.length === 0 ? "No attempt recorded; cannot say whether a provider was called." : unlinked.length || started.length < attempts.length ? "Attempt records and start events do not fully match." : `${attempts.length} attempt(s), each linked to a start event.` });

  const outcomeEvent = has("EXECUTION_COMPLETED") || has("EXECUTION_FAILED") || has("TASK_CANCELLED") || has("TASK_COMPLETED");
  const cancelled = task.status === "CANCELLED";
  stages.push({ key: "outcome", label: "Outcome", state: !terminal ? "UNTESTED" : cancelled ? "CONDITIONAL" : outcomeEvent ? "VERIFIED" : "INSUFFICIENT_EVIDENCE",
    note: !terminal ? "Run not finished." : cancelled ? "Cancelled; remote provider stop is not confirmed." : outcomeEvent ? `Status ${task.status} with matching outcome record.` : `Status ${task.status} but no outcome record.` });

  const attemptCost = attempts.reduce((s, a) => s + Number(a.actual_cost ?? 0), 0);
  const taskCost = Number(task.cost_amount ?? 0);
  stages.push({ key: "cost", label: "Measured cost", state: !terminal ? "UNTESTED" : attempts.length === 0 ? "INSUFFICIENT_EVIDENCE" : Math.abs(attemptCost - taskCost) < 1e-9 ? "VERIFIED" : "CONDITIONAL",
    note: !terminal ? "Run not finished." : attempts.length === 0 ? "No attempt costs to compare." : Math.abs(attemptCost - taskCost) < 1e-9 ? "Run cost equals attempt costs." : `Run cost ${taskCost} differs from attempt total ${attemptCost}.` });

  const ctx = events.filter((e) => e.event_type === "CONTEXT_ASSEMBLY_RECORDED");
  stages.push({ key: "context", label: "Context", state: ctx.length ? "CONDITIONAL" : "UNTESTED", note: ctx.length ? "Context inspected only; it was not supplied to the model." : "No context inspection linked." });
  return stages;
}
