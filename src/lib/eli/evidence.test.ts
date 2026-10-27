import { describe, expect, it } from "vitest";
import { assessComparison, assertEliAdvisoryBoundary, detectRepeatedInputs, eliProductionApplicationEnabled, knownCost, ELI_TASK_LIMIT, type Comparison, type EliTask } from "./evidence";

const task = (id: string, extra: Partial<EliTask> = {}): EliTask => ({ id, organization_id: "org", application_id: "app", agent_id: "agent", selected_model_id: "model", status: "COMPLETED", input_snapshot: [{ role: "user", content: "Same required work" }], metadata: { agent_version_id: "version" }, cost_amount: 2, created_at: "2026-10-27T09:00:00Z", ...extra });
const comparison = (extra: Partial<Comparison> = {}): Comparison => ({ baselineRubric: "criteria@1", candidateRubric: "criteria@1", comparable: true, requiredOutcomes: "PASS", safety: "PASS", reliability: "PASS", sufficientPopulation: true, baselineCost: 10, candidateCost: 6, overhead: 1, costBasis: "MEASURED", ...extra });

describe("ELI advisory evidence boundaries", () => {
  it("identifies repeated recorded inputs without declaring savings or quality", async () => {
    const rows = await detectRepeatedInputs("org", [task("a"), task("b")], []);
    expect(rows).toHaveLength(1); expect(rows[0]?.taskIds).toEqual(["a", "b"]); expect(rows[0]?.attributedCost).toBe(4); expect(rows[0]?.outcome.successes).toBe(0);
  });
  it("never merges tenant evidence", async () => { expect(await detectRepeatedInputs("org", [task("a"), task("b", { organization_id: "other" })], [])).toEqual([]); });
  it("does not infer redundancy from semantic similarity", async () => { expect(await detectRepeatedInputs("org", [task("a"), task("b", { input_snapshot: [{ role: "user", content: "Same required work please" }] })], [])).toEqual([]); });
  it("keeps application scopes separate", async () => { expect(await detectRepeatedInputs("org", [task("a"), task("b", { application_id: "other" })], [])).toEqual([]); });
  it("keeps agent versions separate", async () => { expect(await detectRepeatedInputs("org", [task("a"), task("b", { metadata: { agent_version_id: "other" } })], [])).toEqual([]); });
  it("never deduplicates tool side effects", async () => { const t = { input_snapshot: [{ role: "tool", content: "same" }] }; expect(await detectRepeatedInputs("org", [task("a", t), task("b", t)], [])).toEqual([]); });
  it("bounds task analysis to 100 rows", async () => { const rows = Array.from({ length: 101 }, (_, i) => task(String(i))); expect(ELI_TASK_LIMIT).toBe(100); expect((await detectRepeatedInputs("org", rows, []))[0]?.taskIds).toHaveLength(100); });
  it("requires unchanged evaluation rubrics", () => { expect(assessComparison(comparison({ candidateRubric: "criteria@2" })).state).toBe("INCONCLUSIVE"); });
  it("requires comparable populations", () => { expect(assessComparison(comparison({ comparable: false })).net).toBeNull(); });
  it("missing quality is not a pass despite lower cost", () => { expect(assessComparison(comparison({ requiredOutcomes: "UNKNOWN" })).state).toBe("INCONCLUSIVE"); });
  it("critical safety failure blocks benefit claims", () => { expect(assessComparison(comparison({ safety: "FAIL" })).state).toBe("BLOCKED"); });
  it("reliability regression blocks benefit claims", () => { expect(assessComparison(comparison({ reliability: "FAIL" })).state).toBe("BLOCKED"); });
  it("unknown overhead cannot produce net savings", () => { expect(assessComparison(comparison({ overhead: null })).net).toBeNull(); });
  it("configured rates are not measured realised savings", () => { expect(assessComparison(comparison({ costBasis: "CONFIGURED_RATE" })).state).toBe("INCONCLUSIVE"); });
  it("net savings subtract execution and incremental overhead", () => { expect(assessComparison(comparison())).toMatchObject({ net: 3, percent: 30 }); });
  it("rejects an optimisation whose overhead outweighs savings", () => { expect(assessComparison(comparison({ overhead: 5 }))).toMatchObject({ state: "BLOCKED", net: -1 }); });
  it("never reports a percentage on zero baseline", () => { expect(assessComparison(comparison({ baselineCost: 0 })).percent).toBeNull(); });
  it("unknown or invalid cost is not free", () => { expect(knownCost(null)).toBeNull(); expect(knownCost("bad")).toBeNull(); expect(knownCost(-1)).toBeNull(); expect(knownCost(0)).toBe(0); });
  it("generic execution paths reject ELI envelopes", () => { expect(() => assertEliAdvisoryBoundary({ version: 1 })).toThrow("advisory only"); expect(() => assertEliAdvisoryBoundary(null)).not.toThrow(); });
  it("production application cannot be enabled by any flags", () => { expect(eliProductionApplicationEnabled({ ELI_PRODUCTION_APPLICATION_ENABLED: "true", ELI_ENABLED: "true" })).toBe(false); });
});