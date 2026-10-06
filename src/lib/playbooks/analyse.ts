import type { PbStepResult } from "@/lib/playbooks/types";

export type PlaybookRunEvidence = {
  id: string;
  status: string;
  cost: number;
  latency_ms: number;
  evaluation_summary: unknown;
  step_results: unknown;
};

export type PlaybookSuggestion = {
  id: string;
  title: string;
  detail: string;
  evidence: string;
  priority: "high" | "medium" | "low";
};

const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

/** Deterministic, advisory diagnostics over recent Playbook runs. */
export function analysePlaybookRuns(runs: PlaybookRunEvidence[]): PlaybookSuggestion[] {
  const recent = runs.slice(0, 30);
  const completed = recent.filter((run) => run.status === "COMPLETED");
  const suggestions: PlaybookSuggestion[] = [];
  const failedChecks = completed.filter((run) => {
    const evaluation = run.evaluation_summary as { total?: number; passed?: boolean } | null;
    return Boolean(evaluation?.total && !evaluation.passed);
  });

  if (failedChecks.length >= 2) {
    suggestions.push({
      id: "checks",
      title: "Tighten the instructions around failed checks",
      detail: "Review the required checks, then make the final step explicitly produce the expected format or content.",
      evidence: `${failedChecks.length} of ${completed.length} recent completed runs failed one or more checks.`,
      priority: failedChecks.length >= Math.max(3, completed.length / 2) ? "high" : "medium",
    });
  }

  const failedSteps = new Map<string, number>();
  for (const run of recent) {
    for (const step of (run.step_results as PbStepResult[] | null) ?? []) {
      if (step.status === "FAILED") failedSteps.set(step.name, (failedSteps.get(step.name) ?? 0) + 1);
    }
  }
  const repeated = [...failedSteps.entries()].sort((a, b) => b[1] - a[1])[0];
  if (repeated && repeated[1] >= 2) {
    suggestions.push({
      id: "step-failures",
      title: `Make “${repeated[0]}” more resilient`,
      detail: "Reduce the amount of work in this step, make its required inputs explicit, or split it into two smaller steps.",
      evidence: `This step failed in ${repeated[1]} recent runs.`,
      priority: "high",
    });
  }

  if (completed.length >= 4) {
    const newest = completed.slice(0, Math.max(2, Math.floor(completed.length / 3)));
    const older = completed.slice(newest.length);
    const recentCost = average(newest.map((run) => Number(run.cost)));
    const olderCost = average(older.map((run) => Number(run.cost)));
    if (olderCost > 0 && recentCost > olderCost * 1.35) {
      suggestions.push({
        id: "cost",
        title: "Review recent cost growth",
        detail: "Shorten repeated context, remove unnecessary steps, or choose a lower-cost model for routine transformations.",
        evidence: `Recent runs cost ${Math.round((recentCost / olderCost - 1) * 100)}% more than the earlier baseline.`,
        priority: "medium",
      });
    }

    const recentTime = average(newest.map((run) => Number(run.latency_ms)));
    const olderTime = average(older.map((run) => Number(run.latency_ms)));
    if (olderTime > 0 && recentTime > olderTime * 1.4) {
      suggestions.push({
        id: "latency",
        title: "Reduce time spent in slow steps",
        detail: "Use the run history to identify the slowest step, then narrow its instruction or remove redundant work.",
        evidence: `Recent runs take ${Math.round((recentTime / olderTime - 1) * 100)}% longer than the earlier baseline.`,
        priority: "low",
      });
    }
  }

  return suggestions;
}