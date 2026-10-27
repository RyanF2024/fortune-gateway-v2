import { describe, expect, it } from "vitest";
import { outcomeByGroup } from "./evaluate";

describe("outcomeByGroup", () => {
  it("excludes unevaluated runs from fail rate and never counts them as success", () => {
    const g = outcomeByGroup([
      { key: "a", label: "A", state: "SUCCEEDED", cost: 1 },
      { key: "a", label: "A", state: "FAILED", cost: 1 },
      { key: "a", label: "A", state: "NOT_EVALUATED", cost: 1 },
    ])[0]!;
    expect(g.population).toBe(3);
    expect(g.evaluated).toBe(2);
    expect(g.successes).toBe(1);
    expect(g.failRate).toBe(0.5);
    expect(g.value).toBe(2);
  });
  it("reports no cost per success when an evaluated cost is unknown", () => {
    const g = outcomeByGroup([{ key: "a", label: "A", state: "SUCCEEDED", cost: null }])[0]!;
    expect(g.value).toBeNull();
    expect(g.unknown_cost).toBe(1);
  });
  it("has no fail rate when nothing was evaluated", () => {
    expect(outcomeByGroup([{ key: "a", label: "A", state: "NOT_EVALUATED", cost: 1 }])[0]!.failRate).toBeNull();
  });
});
