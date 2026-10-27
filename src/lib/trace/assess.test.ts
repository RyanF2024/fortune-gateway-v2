import { describe, it, expect } from "vitest";
import { assessTrace, safePayload, sequenceGaps } from "./assess";

const st = (s: ReturnType<typeof assessTrace>, k: string) => s.find((x) => x.key === k)!.state;
const ev = (n: number, t: string, ex: string | null = null) => ({ sequence_number: n, event_type: t, execution_id: ex });

describe("trace assessment", () => {
  it("verifies a complete, consistent run", () => {
    const s = assessTrace({ status: "COMPLETED", cost_amount: 0.002 }, [{ id: "a", attempt_number: 1, status: "COMPLETED", actual_cost: 0.002 }],
      [ev(1, "TASK_CREATED"), ev(2, "EXECUTION_STARTED", "a"), ev(3, "EXECUTION_COMPLETED", "a")], { routing: true });
    expect(s.every((x) => x.key === "context" || x.state === "VERIFIED")).toBe(true);
  });
  it("never treats a missing attempt as proof of no send", () => {
    expect(st(assessTrace({ status: "FAILED" }, [], [ev(1, "TASK_CREATED")]), "attempts")).toBe("INSUFFICIENT_EVIDENCE");
  });
  it("flags sequence gaps", () => {
    expect(sequenceGaps([ev(1, "A"), ev(3, "B")])).toEqual([2]);
    expect(st(assessTrace({ status: "RUNNING" }, [], [ev(1, "A"), ev(3, "B")]), "ordering")).toBe("CONDITIONAL");
  });
  it("cancellation is conditional, not verified stop", () => {
    expect(st(assessTrace({ status: "CANCELLED" }, [], [ev(1, "TASK_CANCELLED")]), "outcome")).toBe("CONDITIONAL");
  });
  it("truncated retrieval is insufficient evidence", () => {
    expect(st(assessTrace({ status: "COMPLETED" }, [], [ev(1, "A")], { truncated: true }), "ordering")).toBe("INSUFFICIENT_EVIDENCE");
  });
  it("cost mismatch is conditional", () => {
    expect(st(assessTrace({ status: "COMPLETED", cost_amount: 1 }, [{ id: "a", attempt_number: 1, status: "COMPLETED", actual_cost: 0.5 }], [ev(1, "EXECUTION_STARTED", "a")]), "cost")).toBe("CONDITIONAL");
  });
  it("strips raw content from payloads", () => {
    expect(safePayload({ code: "X", prompt: "secret", input: [{ content: "s" }] })).toEqual({ code: "X" });
  });
});
