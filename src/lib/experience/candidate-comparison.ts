import { decisionMatrixBlockSchema, metricGridBlockSchema } from "./contracts";

export type CandidateComparisonEvidence = {
  candidate: { id: string; agent_id: string; base_version_id: string; saved_version_id: string | null; title: string };
  baseline: { id: string; agent_id: string; version_number: number } | null;
  assurances: { id: string; agent_id: string; version_id: string | null; candidate_id: string | null; verdict: string; kind: string; created_at: string }[];
  experiment: { id: string; candidate_id: string; base_version_id: string; status: string; source_task_ids: string[] } | null;
  runs: { source_task_id: string; arm: string; status: string; cost_usd: number | null; latency_ms: number | null }[];
  evaluation?: { id: string; experiment_id: string; candidate_id: string; verdict: string; created_at: string } | null;
};

/** Paired, recorded evidence only. No winner, production permission or fabricated fulfilment score. */
export function buildCandidateComparison(input: CandidateComparisonEvidence) {
  const { candidate, baseline } = input;
  if (!baseline || baseline.id !== candidate.base_version_id || baseline.agent_id !== candidate.agent_id) return null;
  const experiment = input.experiment?.candidate_id === candidate.id && input.experiment.base_version_id === baseline.id ? input.experiment : null;
  const ids = experiment ? [...new Set(experiment.source_task_ids)].slice(0, 20) : [];
  const pairs = ids.map((id) => ({ b: input.runs.filter((r) => r.source_task_id === id && r.arm === "BASELINE"), c: input.runs.filter((r) => r.source_task_id === id && r.arm === "CANDIDATE") })).filter((p) => p.b.length === 1 && p.c.length === 1);
  const complete = experiment?.status === "COMPLETED" && ids.length > 0 && pairs.length === ids.length && experiment.source_task_ids.length <= 20;
  const options = [{ key: "baseline", label: `Recorded baseline · v${baseline.version_number}` }, { key: "candidate", label: `Proposed · ${candidate.title.slice(0, 60)}` }];
  const reference = experiment ? [{ label: "Recorded replay experiment", state: "VERIFIED" as const, note: "Paired replay telemetry; not verified task fulfilment or production cost.", ref: `/app/improve/experiments/${experiment.id}` }] : [];
  const matrix = decisionMatrixBlockSchema.parse({
    kind: "decisionMatrix", blockVersion: 1, title: "Candidate evaluation matrix", options,
    criteria: [
      { key: "assurance", label: "Recorded ASSURE verdict", description: "Exact baseline version or candidate-bound evidence only.", critical: true },
      { key: "replay", label: "Paired replay completion", description: "Technical completion of the same recorded input sample, not outcome fulfilment.", critical: true },
      { key: "evaluation", label: "Recorded replay evaluation", description: "Canonical fixed-rule evaluation for this exact experiment; not production ACCEPT permission.", critical: true },
      { key: "outcomes", label: "Required outcome preservation", description: "Requires independently verified matching outcome criteria and results.", critical: true },
      { key: "release", label: "Current release eligibility", description: "Independent ACCEPT, policy, human approval and permit gates.", critical: true },
    ],
    cells: options.flatMap((option) => {
      const decision = input.assurances.filter((a) => a.agent_id === candidate.agent_id && (option.key === "baseline" ? a.version_id === baseline.id : a.candidate_id === candidate.id && a.version_id === null)).sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))[0];
      const conclusive = decision && decision.kind !== "GRANDFATHERED" && ["APPROVE", "BLOCK", "REJECT"].includes(decision.verdict);
      const runs = pairs.map((p) => option.key === "baseline" ? p.b[0] : p.c[0]);
      const evaluation = complete && input.evaluation?.experiment_id === experiment?.id && input.evaluation.candidate_id === candidate.id ? input.evaluation : null;
      return [
        { optionKey: option.key, criterionKey: "assurance", result: conclusive ? decision.verdict === "APPROVE" ? "PASS" : "FAIL" : "UNKNOWN", note: decision ? `${decision.kind}: ${decision.verdict}, recorded ${decision.created_at}. Not current release authority.` : "No exact-bound assurance decision recorded.", evidence: decision ? [{ label: "ASSURE decision", state: "VERIFIED", note: "Recorded verdict, not outcome proof.", ref: `/app/assure/decisions/${decision.id}` }] : [] },
        { optionKey: option.key, criterionKey: "replay", result: complete ? runs.every((r) => r?.status === "COMPLETED") ? "PASS" : "FAIL" : "UNKNOWN", note: complete ? `${runs.filter((r) => r?.status === "COMPLETED").length}/${ids.length} paired attempts completed.` : "Complete, uniquely paired replay evidence is unavailable.", evidence: reference },
        { optionKey: option.key, criterionKey: "evaluation", result: option.key === "baseline" ? "NOT_APPLICABLE" : evaluation?.verdict === "ACCEPT" ? "PASS" : evaluation?.verdict === "REJECT" ? "FAIL" : "UNKNOWN", note: option.key === "baseline" ? "The recorded comparison evaluation judges the proposed change, not its baseline." : evaluation ? `Recorded ${evaluation.verdict} at ${evaluation.created_at}; not fulfilment proof or live authority.` : "No exact-experiment evaluation is available.", evidence: evaluation && option.key === "candidate" ? [{ label: "Recorded replay evaluation", state: "VERIFIED", note: `Canonical evaluation ${evaluation.id}; fixed rules only.`, ref: `/app/improve/experiments/${evaluation.experiment_id}` }] : [] },
        { optionKey: option.key, criterionKey: "outcomes", result: "UNKNOWN", note: "Replay completion and answer similarity do not establish required outcome preservation.", evidence: [] },
        { optionKey: option.key, criterionKey: "release", result: "UNKNOWN", note: "Current release eligibility is not evaluated by this display.", evidence: [] },
      ];
    }),
  });
  const grids = options.map((option) => {
    const rows = pairs.map((p) => option.key === "baseline" ? p.b[0] : p.c[0]);
    const coverage = ids.length ? pairs.length / ids.length * 100 : null;
    const values = (key: "cost_usd" | "latency_ms") => complete && rows.every((r) => r?.status === "COMPLETED" && r[key] !== null && Number.isFinite(r[key]) && Number(r[key]) >= 0) ? rows.map((r) => Number(r?.[key])) : null;
    const cost = values("cost_usd"), latency = values("latency_ms");
    const failures = complete ? rows.filter((r) => r?.status !== "COMPLETED").length / rows.length * 100 : null;
    return metricGridBlockSchema.parse({ kind: "metricGrid", blockVersion: 1, title: option.label, metrics: [
      { key: "cost", label: "Replay cost per attempt", value: cost ? cost.reduce((a, b) => a + b, 0) / cost.length : null, unit: "USD", state: cost ? "MEASURED" : "UNKNOWN", note: "Recorded complete replay sample only; not an invoice or production savings claim.", sampleCount: rows.length, coveragePercent: coverage, evidence: reference },
      { key: "latency", label: "Replay latency per attempt", value: latency ? latency.reduce((a, b) => a + b, 0) / latency.length : null, unit: "MS", state: latency ? "MEASURED" : "UNKNOWN", note: "Null, partial or failed-attempt timing is not treated as zero.", sampleCount: rows.length, coveragePercent: coverage, evidence: reference },
      { key: "failures", label: "Technical failure rate", value: failures, unit: "PERCENT", state: failures === null ? "UNKNOWN" : "MEASURED", note: "Technical failures on a complete paired replay sample; not fulfilment failures.", sampleCount: rows.length, coveragePercent: coverage, evidence: reference },
    ] });
  });
  return { matrix, grids };
}