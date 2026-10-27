import { describe, it, expect } from "vitest";
import { classifyOutcome, costPerSuccess, evaluateHumanRating, evaluateTechnical, type EvalRow } from "./evaluate";

const row = (e: ReturnType<typeof evaluateTechnical> | { conclusion: any; dimensions: any }, key = "technical"): EvalRow =>
  ({ definition_key: key, definition_version: 1, method: "DETERMINISTIC", status: "COMPLETED", ...e } as EvalRow);

describe("outcome intelligence", () => {
  it("technical success alone is inconclusive, not success", () => {
    expect(classifyOutcome([row(evaluateTechnical({ status: "COMPLETED", output: [{ content: "hi" }] }))]).state).toBe("INCONCLUSIVE");
  });
  it("no evaluation is never a pass", () => { expect(classifyOutcome([]).state).toBe("NOT_EVALUATED"); });
  it("cancelled is not a quality failure", () => {
    expect(classifyOutcome([row(evaluateTechnical({ status: "CANCELLED" }))]).state).toBe("NOT_APPLICABLE");
  });
  it("empty output fails technically", () => {
    expect(evaluateTechnical({ status: "COMPLETED", output: [] }).conclusion).toBe("FAIL");
  });
  it("unfinished run is skipped with no conclusion", () => {
    expect(evaluateTechnical({ status: "RUNNING" })).toMatchObject({ status: "SKIPPED", conclusion: null });
  });
  it("tech pass + good human rating succeeds", () => {
    const t = row(evaluateTechnical({ status: "COMPLETED", output: [{ content: "x" }] }));
    expect(classifyOutcome([t, row(evaluateHumanRating(5), "human_rating")]).state).toBe("SUCCEEDED");
  });
  it("critical failure is not hidden by passes", () => {
    const t = row(evaluateTechnical({ status: "COMPLETED", output: [{ content: "x" }] }));
    expect(classifyOutcome([t, row(evaluateHumanRating(1), "human_rating")]).state).toBe("FAILED");
  });
  it("rating 3 is partial", () => { expect(evaluateHumanRating(3).conclusion).toBe("PARTIAL"); });
  it("cost per success reports coverage and refuses unknown costs", () => {
    expect(costPerSuccess([{ state: "SUCCEEDED", cost: 2 }, { state: "FAILED", cost: 2 }, { state: "NOT_EVALUATED", cost: 1 }]))
      .toMatchObject({ population: 3, evaluated: 2, successes: 1, value: 4 });
    expect(costPerSuccess([{ state: "SUCCEEDED", cost: null }]).value).toBeNull();
  });
});
