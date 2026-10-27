import { describe, expect, it } from "vitest";
import { buildCandidateComparison, type CandidateComparisonEvidence } from "./candidate-comparison";
const id = "11111111-1111-4111-8111-111111111111";
const version = "22222222-2222-4222-8222-222222222222";
const input: CandidateComparisonEvidence = { candidate: { id, agent_id: id, base_version_id: version, saved_version_id: null, title: "Shorter answer" }, baseline: { id: version, agent_id: id, version_number: 1 }, assurances: [], experiment: null, runs: [] };
const paired = (): CandidateComparisonEvidence => ({ ...input, experiment: { id, candidate_id: id, base_version_id: version, status: "COMPLETED", source_task_ids: [id] }, runs: [{ source_task_id: id, arm: "BASELINE", status: "COMPLETED", cost_usd: 0.02, latency_ms: 100 }, { source_task_id: id, arm: "CANDIDATE", status: "COMPLETED", cost_usd: 0.01, latency_ms: 80 }] });
describe("candidate experience evidence", () => {
  it("does not compare an unrelated baseline", () => expect(buildCandidateComparison({ ...input, baseline: { id, agent_id: id, version_number: 2 } })).toBeNull());
  it("keeps all missing evidence unknown, never zero", () => {
    const result = buildCandidateComparison(input);
    expect(result?.matrix.cells.filter((c) => !(c.optionKey === "baseline" && c.criterionKey === "evaluation")).every((c) => c.result === "UNKNOWN")).toBe(true);
    expect(result?.grids.every((g) => g.metrics.every((m) => m.value === null))).toBe(true);
  });
  it("projects exact complete paired telemetry without outcome or release authority", () => {
    const result = buildCandidateComparison(paired());
    expect(result?.grids[0]?.metrics[0]?.value).toBe(0.02);
    expect(result?.grids[1]?.metrics[0]?.value).toBe(0.01);
    expect(result?.grids[1]?.metrics[1]?.value).toBe(80);
    expect(result?.matrix.cells.filter((c) => ["outcomes", "release"].includes(c.criterionKey)).every((c) => c.result === "UNKNOWN")).toBe(true);
  });
  it("refuses partial and duplicate arms as conclusive comparisons", () => {
    const p = paired();
    for (const runs of [p.runs.slice(0, 1), [...p.runs, p.runs[0]].filter((r) => r !== undefined)]) expect(buildCandidateComparison({ ...p, runs })?.grids[0]?.metrics[0]?.value).toBeNull();
  });
  it("does not turn missing timing or failed cost defaults into measured zero", () => {
    const p = paired();
    expect(buildCandidateComparison({ ...p, runs: p.runs.map((r) => ({ ...r, latency_ms: null })) })?.grids[0]?.metrics[1]?.value).toBeNull();
    const failed = buildCandidateComparison({ ...p, runs: p.runs.map((r) => r.arm === "CANDIDATE" ? { ...r, status: "FAILED", cost_usd: 0 } : r) });
    expect(failed?.grids[1]?.metrics[0]?.value).toBeNull();
    expect(failed?.grids[1]?.metrics[2]?.value).toBe(100);
  });
  it("never borrows baseline assurance for the candidate", () => {
    const result = buildCandidateComparison({ ...input, assurances: [{ id, agent_id: id, version_id: version, candidate_id: null, verdict: "APPROVE", kind: "VERSION", created_at: "2026-10-27T15:00:00Z" }] });
    expect(result?.matrix.cells.find((c) => c.optionKey === "baseline" && c.criterionKey === "assurance")?.result).toBe("PASS");
    expect(result?.matrix.cells.find((c) => c.optionKey === "candidate" && c.criterionKey === "assurance")?.result).toBe("UNKNOWN");
  });
  it("projects recorded comparison evaluation only on its exact experiment", () => {
    const p = paired();
    const evaluation = { id, experiment_id: id, candidate_id: id, verdict: "ACCEPT", created_at: "2026-10-27T15:00:00Z" };
    expect(buildCandidateComparison({ ...p, evaluation })?.matrix.cells.find((c) => c.optionKey === "candidate" && c.criterionKey === "evaluation")?.result).toBe("PASS");
    expect(buildCandidateComparison({ ...p, evaluation: { ...evaluation, experiment_id: version } })?.matrix.cells.find((c) => c.optionKey === "candidate" && c.criterionKey === "evaluation")?.result).toBe("UNKNOWN");
  });
});