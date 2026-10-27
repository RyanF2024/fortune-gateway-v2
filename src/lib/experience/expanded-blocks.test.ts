import { describe, expect, it } from "vitest";
import { buildRunExperience } from "./build";
import { decisionMatrixBlockSchema, metricGridBlockSchema, LIMITS, RENDERERS, DRAFT_BLOCK_SCHEMAS, validateDisplayBlock, validateSpec } from "./contracts";

function first<T>(items: T[]): T {
  const item = items[0];
  if (item === undefined) throw new Error("Missing test fixture");
  return item;
}

const proof = { label: "Canonical evidence", state: "VERIFIED", note: "Recorded check", ref: "/app/runs/11111111-1111-4111-8111-111111111111" };
const matrix = () => ({
  kind: "decisionMatrix", blockVersion: 1, title: "Target evidence",
  options: [{ key: "local", label: "Local target" }],
  criteria: [{ key: "privacy", label: "Privacy", description: "Destination evidence", critical: true }],
  cells: [{ optionKey: "local", criterionKey: "privacy", result: "UNKNOWN", note: "No destination proof", evidence: [] as typeof proof[] }],
});
const grid = () => ({
  kind: "metricGrid", blockVersion: 1, title: "Outcome economics",
  metrics: [{ key: "cost_per_success", label: "Cost per successful outcome", value: null as number | null, unit: "USD", state: "UNKNOWN", note: "No proven successes", sampleCount: 4 as number | null, coveragePercent: 25 as number | null, evidence: [] as typeof proof[] }],
});
const spec = (block: unknown) => {
  const base = buildRunExperience({ id: "11111111-1111-4111-8111-111111111111", status: "COMPLETED", output: [] }, [], []);
  return { ...base, blocks: [...base.blocks, block] };
};

describe("decision matrix contracts", () => {
  it("validates an explicit unknown without inventing a pass", () => {
    expect(decisionMatrixBlockSchema.parse(matrix()).cells[0]?.result).toBe("UNKNOWN");
    expect(validateSpec(spec(matrix())).ok).toBe(true);
  });
  it("requires verified evidence for conclusive results", () => {
    for (const result of ["PASS", "FAIL"]) {
      const m = matrix(); first(m.cells).result = result;
      expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
      first(m.cells).evidence = [{ ...proof, state: "MISSING" }];
      expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
      first(m.cells).evidence = [proof];
      expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(true);
    }
  });
  it("rejects undeclared option and criterion references", () => {
    const m = matrix(); first(m.cells).optionKey = "cloud";
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
    first(m.cells).optionKey = "local"; first(m.cells).criterionKey = "cost";
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
  });
  it("rejects duplicate keys and duplicate cells", () => {
    const m = matrix(); m.options.push(first(m.options));
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
    const n = matrix(); n.criteria.push(first(n.criteria));
    expect(decisionMatrixBlockSchema.safeParse(n).success).toBe(false);
    const o = matrix(); o.cells.push(first(o.cells));
    expect(decisionMatrixBlockSchema.safeParse(o).success).toBe(false);
  });
  it("requires complete coverage instead of implicit missing results", () => {
    const m = matrix(); m.options.push({ key: "cloud", label: "Cloud" });
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
    m.cells.push({ ...first(m.cells), optionKey: "cloud" });
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(true);
  });
  it("bounds options and criteria", () => {
    const m = matrix(); m.options = Array.from({ length: LIMITS.matrixOptions + 1 }, (_, i) => ({ key: `o${i}`, label: "Option" }));
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
    const n = matrix(); n.criteria = Array.from({ length: LIMITS.matrixCriteria + 1 }, (_, i) => ({ ...first(n.criteria), key: `c${i}` }));
    expect(decisionMatrixBlockSchema.safeParse(n).success).toBe(false);
  });
  it("rejects scores, approvals and executable commands", () => {
    expect(decisionMatrixBlockSchema.safeParse({ ...matrix(), winner: "local" }).success).toBe(false);
    const m = matrix();
    for (const extra of [{ score: 100 }, { approved: true }, { action: "accept.approve" }]) {
      expect(decisionMatrixBlockSchema.safeParse({ ...m, cells: [{ ...first(m.cells), ...extra }] }).success).toBe(false);
    }
  });
});

describe("metric grid contracts", () => {
  it("preserves unknown cost as null rather than zero", () => {
    expect(metricGridBlockSchema.parse(grid()).metrics[0]?.value).toBeNull();
    expect(validateSpec(spec(grid())).ok).toBe(true);
    const g = grid(); first(g.metrics).value = 0;
    expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
  });
  it("distinguishes measured zero from missing evidence and estimates", () => {
    const g = grid(); first(g.metrics).value = 0; first(g.metrics).state = "MEASURED";
    expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    first(g.metrics).evidence = [proof];
    expect(metricGridBlockSchema.safeParse(g).success).toBe(true);
    first(g.metrics).state = "ESTIMATED"; first(g.metrics).evidence = [];
    expect(metricGridBlockSchema.safeParse(g).success).toBe(true);
    first(g.metrics).value = null;
    expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
  });
  it("rejects nonfinite, negative and invalid unit-domain values", () => {
    for (const value of [NaN, Infinity, -1]) {
      const g = grid(); Object.assign(first(g.metrics), { value, state: "ESTIMATED" });
      expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    }
    for (const [unit, value] of [["PERCENT", 101], ["COUNT", 1.5], ["TOKENS", 2.5], ["EUR", 1]]) {
      const g = grid(); Object.assign(first(g.metrics), { unit, value, state: "ESTIMATED" });
      expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    }
  });
  it("bounds coverage and sample counts", () => {
    for (const fields of [{ coveragePercent: 101 }, { coveragePercent: -1 }, { sampleCount: -1 }, { sampleCount: 1.5 }]) {
      const g = grid(); Object.assign(first(g.metrics), fields);
      expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    }
  });
  it("rejects duplicate metrics, empty grids and oversized grids", () => {
    const g = grid(); g.metrics.push(first(g.metrics));
    expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    expect(metricGridBlockSchema.safeParse({ ...grid(), metrics: [] }).success).toBe(false);
    expect(metricGridBlockSchema.safeParse({ ...grid(), metrics: Array.from({ length: LIMITS.metrics + 1 }, (_, i) => ({ ...first(grid().metrics), key: `m${i}` })) }).success).toBe(false);
  });
  it("rejects formulas, charge mutations, raw styles and external evidence links", () => {
    for (const extra of [{ formula: "eval(input)" }, { charge: 10 }, { color: "red" }]) {
      expect(metricGridBlockSchema.safeParse({ ...grid(), metrics: [{ ...first(grid().metrics), ...extra }] }).success).toBe(false);
    }
    for (const ref of ["javascript:alert(1)", "https://example.com", "//example.com"]) {
      const g = grid(); first(g.metrics).evidence = [{ ...proof, ref }];
      expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    }
  });
  it("rejects unsupported block versions and registers both trusted renderers", () => {
    expect(metricGridBlockSchema.safeParse({ ...grid(), blockVersion: 2 }).success).toBe(false);
    expect(decisionMatrixBlockSchema.safeParse({ ...matrix(), blockVersion: 2 }).success).toBe(false);
    expect(RENDERERS.metricGrid.schema).toBe(metricGridBlockSchema);
    expect(RENDERERS.decisionMatrix.schema).toBe(decisionMatrixBlockSchema);
    expect(Object.keys(DRAFT_BLOCK_SCHEMAS)).toEqual([]);
  });
  it("validates standalone blocks and rejects incorrect kinds, invalid evidence and oversized input", () => {
    expect(validateDisplayBlock("decisionMatrix", matrix())?.cells[0]?.result).toBe("UNKNOWN");
    expect(validateDisplayBlock("metricGrid", grid())?.metrics[0]?.value).toBeNull();
    expect(validateDisplayBlock("metricGrid", matrix())).toBeNull();
    expect(validateDisplayBlock("decisionMatrix", { ...matrix(), cells: [] })).toBeNull();
    expect(validateDisplayBlock("metricGrid", { ...grid(), title: "x".repeat(LIMITS.specBytes) })).toBeNull();
  });
});