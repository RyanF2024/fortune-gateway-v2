import { classifyOutcome, costPerSuccess, type EvalRow } from "@/lib/outcome/evaluate";

export const ELI_VERSION = 1;
export const ELI_TASK_LIMIT = 100;
export const ELI_EVIDENCE_LIMIT = 500;
export type EliTask = { id: string; organization_id: string; application_id: string; agent_id: string | null; selected_model_id: string | null; status: string; input_snapshot: unknown; metadata: Record<string, unknown> | null; cost_amount: number | string | null; created_at: string };
export type EliEvaluation = EvalRow & { id: string; task_id: string };
export type EliOpportunity = { key: string; taskIds: string[]; agentId: string | null; baseVersionId: string | null; applicationId: string; modelId: string | null; attributedCost: number | null; unknownCosts: number; outcome: ReturnType<typeof costPerSuccess>; evaluationIds: string[]; first: string; last: string };
export const knownCost = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const n = Number(value); return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Identical recorded inputs establish repetition, not identical effective requests or removable work. */
export async function detectRepeatedInputs(org: string, tasks: EliTask[], evals: EliEvaluation[]): Promise<EliOpportunity[]> {
  const groups = new Map<string, EliTask[]>();
  for (const t of tasks.slice(0, ELI_TASK_LIMIT)) {
    if (t.organization_id !== org || t.status !== "COMPLETED" || t.metadata?.["cache_hit"] || !t.selected_model_id) continue;
    if (!Array.isArray(t.input_snapshot) || !t.input_snapshot.length || !t.input_snapshot.every(m => m && typeof m === "object" && m.role !== "tool" && typeof m.content === "string")) continue;
    const version = typeof t.metadata?.["agent_version_id"] === "string" ? t.metadata["agent_version_id"] : null;
    const representation = JSON.stringify([org, t.application_id, t.agent_id, version, t.selected_model_id, t.input_snapshot]);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(representation));
    const key = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
    const g = groups.get(key) ?? []; g.push(t); groups.set(key, g);
  }
  return [...groups].filter(([, g]) => g.length >= 2).map(([key, g]) => {
    const first = g[0]; if (!first) throw new Error("Empty evidence group");
    const ids = new Set(g.map(t => t.id)); const evaluations = evals.filter(e => ids.has(e.task_id));
    const costs = g.map(t => knownCost(t.cost_amount));
    const dates = g.map(t => t.created_at).sort();
    return { key, taskIds: g.map(t => t.id).sort(), agentId: first.agent_id, baseVersionId: typeof first.metadata?.["agent_version_id"] === "string" ? first.metadata["agent_version_id"] : null,
      applicationId: first.application_id, modelId: first.selected_model_id, attributedCost: costs.some(c => c === null) ? null : costs.reduce<number>((s, c) => s + (c ?? 0), 0), unknownCosts: costs.filter(c => c === null).length,
      outcome: costPerSuccess(g.map(t => ({ state: classifyOutcome(evaluations.filter(e => e.task_id === t.id)).state, cost: knownCost(t.cost_amount) }))),
      evaluationIds: evaluations.map(e => e.id).sort(), first: dates[0] ?? "", last: dates[dates.length - 1] ?? "" };
  }).sort((a, b) => b.taskIds.length - a.taskIds.length || a.key.localeCompare(b.key));
}

/** These are contract/comparability checks, not a new outcome scoring or approval engine. */
export type Comparison = { baselineRubric: string | null; candidateRubric: string | null; comparable: boolean; requiredOutcomes: "PASS" | "FAIL" | "UNKNOWN"; safety: "PASS" | "FAIL" | "UNKNOWN"; reliability: "PASS" | "FAIL" | "UNKNOWN"; sufficientPopulation: boolean; baselineCost: number | null; candidateCost: number | null; overhead: number | null; costBasis: "MEASURED" | "CONFIGURED_RATE" | "UNKNOWN" };
export function assessComparison(c: Comparison) {
  if (c.requiredOutcomes === "FAIL" || c.safety === "FAIL" || c.reliability === "FAIL") return { state: "BLOCKED", net: null, percent: null, reason: "Required outcome, safety or reliability regression." };
  if (!c.comparable || !c.baselineRubric || c.baselineRubric !== c.candidateRubric || !c.sufficientPopulation || c.requiredOutcomes !== "PASS" || c.safety !== "PASS" || c.reliability !== "PASS") return { state: "INCONCLUSIVE", net: null, percent: null, reason: "Comparable unchanged criteria and independent outcome/safety/reliability evidence required." };
  const b = knownCost(c.baselineCost), a = knownCost(c.candidateCost), overhead = knownCost(c.overhead);
  if (b === null || a === null || overhead === null || c.costBasis !== "MEASURED") return { state: "INCONCLUSIVE", net: null, percent: null, reason: "Comparable measured costs and incremental overhead required." };
  const net = b - a - overhead;
  return { state: net > 0 ? "VERIFIED" : "BLOCKED", net, percent: b > 0 ? net / b * 100 : null, reason: net > 0 ? "Measured net benefit; this is not release authority." : "No positive net benefit after overhead." };
}

export function assertEliAdvisoryBoundary(metadata: unknown) {
  if (metadata !== null && metadata !== undefined) throw new Error("ELI is advisory only: inference experiments, approvals and version saves are unavailable.");
}
export const eliProductionApplicationEnabled = (_env: Record<string, string | undefined>) => false;