import { describe, expect, it } from "vitest";
import { buildRunExperience } from "./build";
import { decisionMatrixBlockSchema, metricGridBlockSchema, LIMITS, RENDERERS, validateSpec } from "./contracts";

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

describe("draft decision matrix contracts", () => {
  it("validates an explicit unknown without inventing a pass", () => {
    expect(decisionMatrixBlockSchema.parse(matrix()).cells[0]?.result).toBe("UNKNOWN");
    expect(validateSpec(spec(matrix())).ok).toBe(true);
  });
  it("requires verified evidence for conclusive results", () => {
    for (const result of ["PASS", "FAIL"]) {
      const m = matrix(); m.cells[0].result = result;
      expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
      m.cells[0].evidence = [{ ...proof, state: "MISSING" }];
      expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
      m.cells[0].evidence = [proof];
      expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(true);
    }
  });
  it("rejects undeclared option and criterion references", () => {
    const m = matrix(); m.cells[0].optionKey = "cloud";
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
    m.cells[0].optionKey = "local"; m.cells[0].criterionKey = "cost";
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
  });
  it("rejects duplicate keys and duplicate cells", () => {
    const m = matrix(); m.options.push(m.options[0]);
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
    const n = matrix(); n.criteria.push(n.criteria[0]);
    expect(decisionMatrixBlockSchema.safeParse(n).success).toBe(false);
    const o = matrix(); o.cells.push(o.cells[0]);
    expect(decisionMatrixBlockSchema.safeParse(o).success).toBe(false);
  });
  it("requires complete coverage instead of implicit missing results", () => {
    const m = matrix(); m.options.push({ key: "cloud", label: "Cloud" });
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
    m.cells.push({ ...m.cells[0], optionKey: "cloud" });
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(true);
  });
  it("bounds options and criteria", () => {
    const m = matrix(); m.options = Array.from({ length: LIMITS.matrixOptions + 1 }, (_, i) => ({ key: `o${i}`, label: "Option" }));
    expect(decisionMatrixBlockSchema.safeParse(m).success).toBe(false);
    const n = matrix(); n.criteria = Array.from({ length: LIMITS.matrixCriteria + 1 }, (_, i) => ({ ...n.criteria[0], key: `c${i}` }));
    expect(decisionMatrixBlockSchema.safeParse(n).success).toBe(false);
  });
  it("rejects scores, approvals and executable commands", () => {
    expect(decisionMatrixBlockSchema.safeParse({ ...matrix(), winner: "local" }).success).toBe(false);
    const m = matrix();
    for (const extra of [{ score: 100 }, { approved: true }, { action: "accept.approve" }]) {
      expect(decisionMatrixBlockSchema.safeParse({ ...m, cells: [{ ...m.cells[0], ...extra }] }).success).toBe(false);
    }
  });
});

describe("draft metric grid contracts", () => {
  it("preserves unknown cost as null rather than zero", () => {
    expect(metricGridBlockSchema.parse(grid()).metrics[0]?.value).toBeNull();
    expect(validateSpec(spec(grid())).ok).toBe(true);
    const g = grid(); g.metrics[0].value = 0;
    expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
  });
  it("distinguishes measured zero from missing evidence and estimates", () => {
    const g = grid(); g.metrics[0].value = 0; g.metrics[0].state = "MEASURED";
    expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    g.metrics[0].evidence = [proof];
    expect(metricGridBlockSchema.safeParse(g).success).toBe(true);
    g.metrics[0].state = "ESTIMATED"; g.metrics[0].evidence = [];
    expect(metricGridBlockSchema.safeParse(g).success).toBe(true);
    g.metrics[0].value = null;
    expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
  });
  it("rejects nonfinite, negative and invalid unit-domain values", () => {
    for (const value of [NaN, Infinity, -1]) {
      const g = grid(); Object.assign(g.metrics[0], { value, state: "ESTIMATED" });
      expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    }
    for (const [unit, value] of [["PERCENT", 101], ["COUNT", 1.5], ["TOKENS", 2.5], ["EUR", 1]]) {
      const g = grid(); Object.assign(g.metrics[0], { unit, value, state: "ESTIMATED" });
      expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    }
  });
  it("bounds coverage and sample counts", () => {
    for (const fields of [{ coveragePercent: 101 }, { coveragePercent: -1 }, { sampleCount: -1 }, { sampleCount: 1.5 }]) {
      const g = grid(); Object.assign(g.metrics[0], fields);
      expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    }
  });
  it("rejects duplicate metrics, empty grids and oversized grids", () => {
    const g = grid(); g.metrics.push(g.metrics[0]);
    expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    expect(metricGridBlockSchema.safeParse({ ...grid(), metrics: [] }).success).toBe(false);
    expect(metricGridBlockSchema.safeParse({ ...grid(), metrics: Array.from({ length: LIMITS.metrics + 1 }, (_, i) => ({ ...grid().metrics[0], key: `m${i}` })) }).success).toBe(false);
  });
  it("rejects formulas, charge mutations, raw styles and external evidence links", () => {
    for (const extra of [{ formula: "eval(input)" }, { charge: 10 }, { color: "red" }]) {
      expect(metricGridBlockSchema.safeParse({ ...grid(), metrics: [{ ...grid().metrics[0], ...extra }] }).success).toBe(false);
    }
    for (const ref of ["javascript:alert(1)", "https://example.com", "//example.com"]) {
      const g = grid(); g.metrics[0].evidence = [{ ...proof, ref }];
      expect(metricGridBlockSchema.safeParse(g).success).toBe(false);
    }
  });
  it("rejects unsupported block versions and keeps renderers unwired", () => {
    expect(metricGridBlockSchema.safeParse({ ...grid(), blockVersion: 2 }).success).toBe(false);
    expect(decisionMatrixBlockSchema.safeParse({ ...matrix(), blockVersion: 2 }).success).toBe(false);
    expect(Object.keys(RENDERERS)).not.toContain("metricGrid");
    expect(Object.keys(RENDERERS)).not.toContain("decisionMatrix");
  });
});