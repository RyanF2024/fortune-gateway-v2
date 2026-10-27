import { classifyOutcome, costPerSuccess, type EvalRow } from "./evaluate";

export type OutcomeCostTask = { id: string; cost_amount: unknown; fabric_policy_id?: string | null };
export type OutcomeCostAttempt = { task_id: string; execution_target_id?: string | null; dispatch_evidence?: unknown };
export type TaskEvaluation = EvalRow & { task_id: string };
export function outcomeEconomics(tasks: OutcomeCostTask[], evaluations: TaskEvaluation[], attempts: OutcomeCostAttempt[] = []) {
  const rows = tasks.map(t => {
    const relevant = attempts.filter(a => a.task_id === t.id);
    const fabric = !!t.fabric_policy_id || relevant.some(a => !!a.execution_target_id);
    const verified = !fabric || relevant.length > 0 && relevant.every(a => {
      const e = a.dispatch_evidence;
      return !!e && typeof e === "object" && "cost_known" in e && e.cost_known === true;
    });
    const numeric = t.cost_amount == null || t.cost_amount === "" ? null : Number(t.cost_amount);
    const cost = verified && numeric !== null && Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
    return { taskId: t.id, state: classifyOutcome(evaluations.filter(e => e.task_id === t.id)).state, cost };
  });
  return { rows, summary: costPerSuccess(rows), billingImpact: "REPORTING_ONLY" as const };
}