import { describe, expect, it } from "vitest";
import { recommendReplay, replayWorstCaseUsd, replayTruncated, REPLAY_MAX_OUTPUT_TOKENS, type ReplayOutcome, type ReplayRun } from "./recommend";

const ids = ["t1", "t2"];
const runs: ReplayRun[] = ids.flatMap((t) => (["BASELINE", "CANDIDATE"] as const).map((arm) => ({ id: `${t}-${arm}`, source_task_id: t, arm, status: "COMPLETED", latency_ms: arm === "BASELINE" ? 200 : 100, cost_usd: 0.01 })));
const claims = runs.map((r) => ({ source_task_id: r.source_task_id, arm: r.arm, status: "SETTLED", settled_cost_usd: r.arm === "BASELINE" ? 0.02 : 0.01 }));
const outcomes = (fulfil: "PASS" | "FAIL" | null, candFulfil: "PASS" | "FAIL" | null = fulfil): ReplayOutcome[] => runs.flatMap((r) => [
  { replay_run_id: r.id, definition_key: "technical", status: "COMPLETED", conclusion: "PASS" as const },
  { replay_run_id: r.id, definition_key: "fulfilment", ...((r.arm === "CANDIDATE" ? candFulfil : fulfil) ? { status: "COMPLETED", conclusion: (r.arm === "CANDIDATE" ? candFulfil : fulfil)! } : { status: "NOT_EVALUATED", conclusion: null }) },
]);
const base = { experimentStatus: "COMPLETED", sourceTaskIds: ids, runs, claims };

describe("replay recommendation", () => {
  it("missing fulfilment evidence is insufficient, never a pass", () => {
    const r = recommendReplay({ ...base, outcomes: outcomes(null) });
    expect(r.verdict).toBe("INSUFFICIENT_EVIDENCE");
    expect(r.dimensions.fulfilment.state).toBe("UNKNOWN");
  });
  it("never authorises promotion, even when the candidate looks better", () => {
    const r = recommendReplay({ ...base, outcomes: outcomes("PASS") });
    expect(r.verdict).toBe("WORTH_REVIEW");
    expect(r.authorises).toBe(false);
  });
  it("keeps the baseline when the candidate fulfils fewer tasks", () => {
    expect(recommendReplay({ ...base, outcomes: outcomes("PASS", "FAIL") }).verdict).toBe("KEEP_BASELINE");
  });
  it("unknown send cost blocks the verdict and hides cost, not zero", () => {
    const r = recommendReplay({ ...base, claims: [...claims.slice(1), { ...claims[0]!, status: "UNKNOWN_COST", settled_cost_usd: null }], outcomes: outcomes("PASS") });
    expect(r.verdict).toBe("INSUFFICIENT_EVIDENCE");
    expect(r.dimensions.cost.candidate).toBeNull();
  });
  it("an unfinished replay is insufficient", () => {
    expect(recommendReplay({ ...base, experimentStatus: "STOPPED_COST_CAP", outcomes: outcomes("PASS") }).verdict).toBe("INSUFFICIENT_EVIDENCE");
  });
  it("reports latency and cost separately per arm", () => {
    const r = recommendReplay({ ...base, outcomes: outcomes("PASS") });
    expect(r.dimensions.latency).toMatchObject({ baseline: 200, candidate: 100 });
    expect(r.dimensions.cost).toMatchObject({ baseline: 0.02, candidate: 0.01 });
  });
  it("worst-case reservation is positive and covers 8000 output tokens", () => {
    expect(replayWorstCaseUsd([{ content: "hi" }], { input_cost_per_unit: 1, output_cost_per_unit: 10 })).toBeGreaterThanOrEqual(0.08);
  });
  it("a human fulfilment review counts even beside the original not-evaluated row", () => {
    const rows = [...outcomes(null), ...runs.map((r) => ({ replay_run_id: r.id, definition_key: "fulfilment", status: "COMPLETED", conclusion: "PASS" as const }))];
    const r = recommendReplay({ ...base, outcomes: rows });
    expect(r.dimensions.fulfilment).toMatchObject({ state: "MEASURED", baseline: 100, candidate: 100 });
  });
  it("a technically failed send counts as not fulfilling the task, never unknown or pass", () => {
    const rows = outcomes("PASS").map((o) => o.replay_run_id === "t1-CANDIDATE" ? (o.definition_key === "technical" ? { ...o, conclusion: "FAIL" as const } : { ...o, status: "NOT_EVALUATED", conclusion: null }) : o);
    const r = recommendReplay({ ...base, outcomes: rows });
    expect(r.dimensions.fulfilment.candidate).toBe(50);
    expect(r.verdict).toBe("KEEP_BASELINE");
  });
  it("the reservation prices the exact hard output cap sent to the provider", () => {
    expect(REPLAY_MAX_OUTPUT_TOKENS).toBe(8000);
    const r = replayWorstCaseUsd([], { input_cost_per_unit: 0, output_cost_per_unit: 10 });
    expect(r).toBeCloseTo((REPLAY_MAX_OUTPUT_TOKENS * 10) / 1e6, 9);
  });
  it("an answer cut off by the cap or refused is not a complete answer", () => {
    expect(replayTruncated("max_output_tokens")).toBe(true);
    expect(replayTruncated("refusal")).toBe(true);
    expect(replayTruncated("stop")).toBe(false);
  });
});
