// Outcome Intelligence: deterministic evaluation and classification. Technical success is never treated as outcome success.
export type Conclusion = "PASS" | "FAIL" | "PARTIAL" | "INCONCLUSIVE" | "NOT_APPLICABLE";
export type DimensionResult = { dimension: string; result: Conclusion | "UNKNOWN"; critical: boolean; note: string };
export type EvalRow = { definition_key: string; definition_version: number; method: string; status: string; conclusion: Conclusion | null; dimensions: DimensionResult[] };
export type OutcomeTask = { status: string; output?: unknown; error_code?: string | null; cost_amount?: number | string | null };
export type OutcomeState = "SUCCEEDED" | "FAILED" | "PARTIAL" | "NOT_EVALUATED" | "INCONCLUSIVE" | "NOT_APPLICABLE";

export const TECHNICAL_DEFINITION = { key: "technical", version: 1 } as const;
const BLOCKED = new Set(["CANCELLED", "IDEMPOTENCY_RACE", "RATE_LIMITED", "BUDGET_EXCEEDED", "POLICY_BLOCKED", "KEY_SCOPE_VIOLATION"]);

/** Deterministic technical check. Fulfilment, quality and downstream impact stay UNKNOWN without evidence. */
export function evaluateTechnical(task: OutcomeTask): { status: "COMPLETED" | "SKIPPED"; conclusion: Conclusion | null; dimensions: DimensionResult[] } {
  if (!["COMPLETED", "FAILED", "TIMEOUT", "CANCELLED"].includes(task.status)) return { status: "SKIPPED", conclusion: null, dimensions: [] };
  const blocked = task.status === "CANCELLED" || BLOCKED.has(task.error_code ?? "");
  const out = Array.isArray(task.output) ? task.output as { content?: unknown }[] : [];
  const nonEmpty = out.some((m) => typeof m.content === "string" && m.content.trim().length > 0);
  const tech: DimensionResult = blocked
    ? { dimension: "technical_correctness", result: "NOT_APPLICABLE", critical: false, note: "Cancelled or blocked; not a model-quality failure." }
    : task.status !== "COMPLETED" ? { dimension: "technical_correctness", result: "FAIL", critical: true, note: `Run ended ${task.status}.` }
    : nonEmpty ? { dimension: "technical_correctness", result: "PASS", critical: true, note: "Completed with non-empty output." }
    : { dimension: "technical_correctness", result: "FAIL", critical: true, note: "Completed with empty output." };
  const unknown = (d: string): DimensionResult => ({ dimension: d, result: "UNKNOWN", critical: false, note: "No evidence." });
  const dims = [tech, unknown("task_fulfilment"), unknown("quality"), unknown("downstream_impact")];
  return { status: "COMPLETED", conclusion: tech.result === "UNKNOWN" ? "INCONCLUSIVE" : tech.result, dimensions: dims };
}

/** Human rating (1-5) → evaluation. 4-5 pass, 3 partial, 1-2 fail. */
export function evaluateHumanRating(rating: number): { conclusion: Conclusion; dimensions: DimensionResult[] } {
  const r: Conclusion = rating >= 4 ? "PASS" : rating === 3 ? "PARTIAL" : "FAIL";
  return { conclusion: r, dimensions: [{ dimension: "task_fulfilment", result: r, critical: true, note: `Human rating ${rating}/5.` }] };
}
export function evaluateBinaryFeedback(rating: number): { conclusion: Conclusion; dimensions: DimensionResult[] } {
  if (rating !== 1 && rating !== -1) throw new Error("Binary feedback must be 1 or -1.");
  const result = rating === 1 ? "PASS" : "FAIL";
  return { conclusion: result, dimensions: [{ dimension: "task_fulfilment", result, critical: true, note: rating === 1 ? "Human thumbs up." : "Human thumbs down." }] };
}

/** Combine evaluations. Missing evidence is never a pass; any critical failure wins over passes. */
export function classifyOutcome(evals: EvalRow[]): { state: OutcomeState; reason: string } {
  const done = evals.filter((e) => e.status === "COMPLETED" && e.conclusion);
  if (!done.length) return { state: "NOT_EVALUATED", reason: "No completed evaluation." };
  const critFail = done.some((e) => e.conclusion === "FAIL" || e.dimensions.some((d) => d.critical && d.result === "FAIL"));
  if (critFail) return { state: "FAILED", reason: "A critical check failed." };
  if (done.every((e) => e.conclusion === "NOT_APPLICABLE")) return { state: "NOT_APPLICABLE", reason: "Cancelled or blocked before an outcome." };
  const fulfilment = done.some((e) => e.dimensions.some((d) => d.dimension === "task_fulfilment" && d.result === "PASS"));
  if (done.some((e) => e.conclusion === "PARTIAL")) return { state: "PARTIAL", reason: "At least one check was partial." };
  const technical = done.some(e => e.dimensions.some(d => d.dimension === "technical_correctness" && d.result === "PASS"));
  if (fulfilment && technical) return { state: "SUCCEEDED", reason: "Technical and fulfilment checks passed." };
  return { state: "INCONCLUSIVE", reason: "Technically fine; usefulness not yet evidenced." };
}

/** Cost per successful outcome over a stated population. Unknown costs are excluded, not zeroed. */
export function costPerSuccess(rows: { state: OutcomeState; cost: number | null }[]) {
  const evaluated = rows.filter((r) => r.state !== "NOT_EVALUATED" && r.state !== "NOT_APPLICABLE");
  const successes = evaluated.filter((r) => r.state === "SUCCEEDED").length;
  const known = evaluated.filter((r) => r.cost !== null);
  const spend = known.reduce((s, r) => s + (r.cost as number), 0);
  return { population: rows.length, evaluated: evaluated.length, successes, unknown_cost: evaluated.length - known.length,
    coverage: rows.length ? evaluated.length / rows.length : 0, value: successes && known.length === evaluated.length ? spend / successes : null };
}

/** Per-task outcome states grouped by a key (agent, model…). Advisory evidence for IMPROVE; never authorises changes. */
export function outcomeByGroup(rows: { key: string; label: string; state: OutcomeState; cost: number | null }[]) {
  const m = new Map<string, { key: string; label: string; rows: { state: OutcomeState; cost: number | null }[] }>();
  for (const r of rows) { const g = m.get(r.key) ?? { key: r.key, label: r.label, rows: [] }; g.rows.push(r); m.set(r.key, g); }
  return [...m.values()].map((g) => {
    const c = costPerSuccess(g.rows);
    const failed = g.rows.filter((r) => r.state === "FAILED" || r.state === "PARTIAL").length;
    return { key: g.key, label: g.label, ...c, failed, failRate: c.evaluated ? failed / c.evaluated : null };
  }).sort((a, b) => (b.failRate ?? -1) - (a.failRate ?? -1));
}
