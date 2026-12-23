import { describe, expect, it } from "vitest";
import { TENANT_MAX_OUTPUT_TOKENS, decideReservation, inputTokenCeiling, worstCaseReservation, type ReserveRow } from "./tenant-budget";

const row = (o: Partial<ReserveRow>): ReserveRow => ({ outcome: "RESERVED", limit_usd: null, token_limit: null, committed_usd: 0, committed_tokens: 0, held_usd: 0, held_tokens: 0, ...o });

describe("tenant budget reservation pricing", () => {
  it("prices the full output cap, not an expected length", () => {
    const r = worstCaseReservation([{ input_cost_per_unit: 2.5, output_cost_per_unit: 10 }], 1000);
    expect(r.usd).toBeCloseTo((1000 * 2.5 + TENANT_MAX_OUTPUT_TOKENS * 10) / 1e6, 8);
    expect(r.tokens).toBe(1000 + TENANT_MAX_OUTPUT_TOKENS);
  });
  it("reserves for the dearest model in the plan, so a fallback cannot exceed the hold", () => {
    const cheap = { input_cost_per_unit: 1, output_cost_per_unit: 2 }, dear = { input_cost_per_unit: 5, output_cost_per_unit: 30 };
    expect(worstCaseReservation([cheap, dear], 500).usd).toBe(worstCaseReservation([dear], 500).usd);
  });
  it("never rounds a reservation down", () => {
    const r = worstCaseReservation([{ input_cost_per_unit: 0.0000001, output_cost_per_unit: 0 }], 1);
    expect(r.usd).toBeGreaterThan(0);
  });
  it("rejects invalid prices and inputs instead of reserving zero", () => {
    expect(() => worstCaseReservation([{ input_cost_per_unit: "x", output_cost_per_unit: 1 }], 10)).toThrow();
    expect(() => worstCaseReservation([{ input_cost_per_unit: -1, output_cost_per_unit: 1 }], 10)).toThrow();
    expect(() => worstCaseReservation([{ input_cost_per_unit: 1, output_cost_per_unit: 1 }], Number.NaN)).toThrow();
    expect(() => worstCaseReservation([{ input_cost_per_unit: 1, output_cost_per_unit: 1 }], 10, 0)).toThrow();
  });
  it("input ceiling grows with messages and tool definitions and covers multi-byte text", () => {
    const base = inputTokenCeiling([{ role: "user", content: "hello" }]);
    expect(inputTokenCeiling([{ role: "user", content: "hello".repeat(100) }])).toBeGreaterThan(base);
    expect(inputTokenCeiling([{ role: "user", content: "hello" }], [{ name: "lookup", parameters: { type: "object" } }])).toBeGreaterThan(base);
    expect(inputTokenCeiling([{ role: "user", content: "回収" }])).toBeGreaterThan(inputTokenCeiling([{ role: "user", content: "ab" }]));
  });
});

describe("tenant budget decision", () => {
  const want = { usd: 0.08, tokens: 8100 };
  it("a tenant without a budget runs unbudgeted", () => {
    expect(decideReservation(row({ outcome: "NO_BUDGET" }), want)).toEqual({ kind: "unbudgeted" });
  });
  it("a recorded reservation lets the run proceed", () => {
    expect(decideReservation(row({ outcome: "RESERVED", limit_usd: 5 }), want)).toEqual({ kind: "reserved" });
  });
  it("an exceeded budget refuses with 402 and states spend, holds and limit", () => {
    const d = decideReservation(row({ outcome: "TENANT_BUDGET_EXCEEDED", limit_usd: 1, committed_usd: 0.9, held_usd: 0.05 }), want);
    expect(d).toMatchObject({ kind: "refused", status: 402, code: "TENANT_BUDGET_EXCEEDED" });
    if (d.kind === "refused") expect(d.message).toContain("$0.9000 spent and $0.0500 held of $1.00");
  });
  it("a token limit refusal reports tokens", () => {
    const d = decideReservation(row({ outcome: "TENANT_BUDGET_EXCEEDED", token_limit: 10000, committed_tokens: 4000, held_tokens: 0 }), want);
    if (d.kind !== "refused") throw new Error("expected refusal");
    expect(d.message).toContain("4000 tokens used and 0 held of 10000");
  });
  it("a missing or unknown answer fails closed", () => {
    for (const r of [null, undefined, row({ outcome: "TASK_MISMATCH" }), row({ outcome: "INVALID_ESTIMATE" }), row({ outcome: "" })])
      expect(decideReservation(r, want)).toMatchObject({ kind: "refused", status: 503, code: "TENANT_BUDGET_UNAVAILABLE" });
  });
});
