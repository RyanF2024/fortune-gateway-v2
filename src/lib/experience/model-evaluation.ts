import { metricGridBlockSchema, type MetricGridBlock } from "./contracts";

export type ExecutionTelemetry = {
  model_id: string | null;
  execution_target_id: string | null;
  status: "STARTED" | "COMPLETED" | "FAILED" | "CANCELLED" | "TIMEOUT";
  latency_ms: number | null;
  actual_cost: number;
  total_tokens: number;
};

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Display-only grid per model from canonical ai_executions rows.
 * STARTED rows are unsettled and excluded from rates; Fabric-target cost is unknown, never zero.
 */
export function buildModelEvaluationGrid(model: { id: string; name: string }, rows: ExecutionTelemetry[]): MetricGridBlock {
  const own = rows.filter((r) => r.model_id === model.id);
  const settled = own.filter((r) => r.status !== "STARTED");
  const done = settled.filter((r) => r.status === "COMPLETED");
  const evidence = settled.length ? [{ label: "Recorded executions", state: "VERIFIED" as const, note: "Canonical execution telemetry for this model.", ref: "/app/runtime" }] : [];
  const timed = done.filter((r) => r.latency_ms !== null && Number.isFinite(r.latency_ms) && r.latency_ms >= 0);
  const latencyCoverage = done.length ? (timed.length / done.length) * 100 : null;
  const latency = timed.length ? avg(timed.map((r) => Number(r.latency_ms))) : null;
  const costKnown = done.length > 0 && done.every((r) => r.execution_target_id === null && Number.isFinite(r.actual_cost) && r.actual_cost >= 0);
  const tokens = done.reduce((a, r) => a + Math.max(0, r.total_tokens), 0);
  const costPerM = costKnown && tokens > 0 ? (done.reduce((a, r) => a + r.actual_cost, 0) / tokens) * 1_000_000 : null;
  const failures = settled.length ? (settled.filter((r) => r.status !== "COMPLETED").length / settled.length) * 100 : null;
  return metricGridBlockSchema.parse({
    kind: "metricGrid", blockVersion: 1, title: model.name.slice(0, 120),
    metrics: [
      { key: "samples", label: "Settled executions", value: settled.length || null, unit: "COUNT", state: settled.length ? "MEASURED" : "UNKNOWN", note: own.length - settled.length ? `${own.length - settled.length} still in progress, excluded.` : "Executions with a recorded final status.", sampleCount: settled.length, coveragePercent: null, evidence },
      { key: "latency", label: "Average latency", value: latency, unit: "MS", state: latency === null ? "UNKNOWN" : "MEASURED", note: "Completed executions with recorded timing only; missing timing is not zero.", sampleCount: timed.length, coveragePercent: latencyCoverage, evidence },
      { key: "cost", label: "Cost per 1M tokens", value: costPerM, unit: "USD", state: costPerM === null ? "UNKNOWN" : "MEASURED", note: costKnown || !done.length ? "Recorded charge over recorded tokens; not an invoice." : "Includes managed-target attempts whose final cost is not confirmed, so shown as unknown.", sampleCount: done.length, coveragePercent: null, evidence },
      { key: "failures", label: "Technical failure rate", value: failures, unit: "PERCENT", state: failures === null ? "UNKNOWN" : "MEASURED", note: "Failed, cancelled or timed-out executions; not outcome failures.", sampleCount: settled.length, coveragePercent: null, evidence },
    ],
  });
}
