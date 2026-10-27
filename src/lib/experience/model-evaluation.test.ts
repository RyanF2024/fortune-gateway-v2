import { describe, expect, it } from "vitest";
import { buildModelEvaluationGrid, type ExecutionTelemetry } from "./model-evaluation";

const m = { id: "m1", name: "Model One" };
const row = (o: Partial<ExecutionTelemetry>): ExecutionTelemetry => ({ model_id: "m1", execution_target_id: null, status: "COMPLETED", latency_ms: 100, actual_cost: 0.001, total_tokens: 1000, ...o });
const metric = (g: ReturnType<typeof buildModelEvaluationGrid>, k: string) => g.metrics.find((x) => x.key === k)!;

describe("model evaluation grid", () => {
  it("computes cost per 1M tokens from recorded charges", () => {
    expect(metric(buildModelEvaluationGrid(m, [row({}), row({ actual_cost: 0.003, total_tokens: 1000 })]), "cost").value).toBeCloseTo(2);
  });
  it("treats managed-target cost as unknown, never zero", () => {
    const c = metric(buildModelEvaluationGrid(m, [row({ execution_target_id: "t", actual_cost: 0 })]), "cost");
    expect(c.value).toBeNull();
    expect(c.state).toBe("UNKNOWN");
  });
  it("excludes in-progress runs from failure rate", () => {
    expect(metric(buildModelEvaluationGrid(m, [row({}), row({ status: "FAILED" }), row({ status: "STARTED" })]), "failures").value).toBe(50);
  });
  it("does not count missing latency as zero", () => {
    const l = metric(buildModelEvaluationGrid(m, [row({ latency_ms: 200 }), row({ latency_ms: null })]), "latency");
    expect(l.value).toBe(200);
    expect(l.coveragePercent).toBe(50);
  });
  it("ignores other models and shows unknown without evidence", () => {
    const g = buildModelEvaluationGrid(m, [row({ model_id: "m2" })]);
    expect(g.metrics.every((x) => x.state === "UNKNOWN" && x.value === null)).toBe(true);
  });
});
