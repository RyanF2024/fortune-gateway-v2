import { describe, expect, it } from "vitest";
import { buildVersionEvaluationMatrix } from "./version-comparison";

const version = { id: "11111111-1111-4111-8111-111111111111", version_number: 1 };
const decision = { id: "22222222-2222-4222-8222-222222222222", verdict: "APPROVE", kind: "A1", created_at: "2026-10-27T15:00:00Z" };

describe("version evidence projection", () => {
  it("projects exact recorded ASSURE verdicts without granting release or outcome success", () => {
    const matrix = buildVersionEvaluationMatrix([{ ...version, decision }], true);
    expect(matrix?.cells.map((cell) => cell.result)).toEqual(["PASS", "UNKNOWN", "UNKNOWN"]);
    expect(matrix?.cells[0]?.evidence[0]?.ref).toBe(`/app/assure/decisions/${decision.id}`);
    for (const verdict of ["BLOCK", "REJECT"]) expect(buildVersionEvaluationMatrix([{ ...version, decision: { ...decision, verdict } }], true)?.cells[0]?.result).toBe("FAIL");
  });
  it("does not pass missing, failed-to-load, grandfathered or inconclusive assurance evidence", () => {
    expect(buildVersionEvaluationMatrix([version], true)?.cells[0]?.result).toBe("UNKNOWN");
    expect(buildVersionEvaluationMatrix([{ ...version, decision }], false)?.cells[0]?.evidence).toEqual([]);
    expect(buildVersionEvaluationMatrix([{ ...version, decision }], false)?.cells[0]?.result).toBe("UNKNOWN");
    for (const patch of [{ kind: "GRANDFATHERED" }, { verdict: "MANUAL_REVIEW" }, { verdict: "INCONCLUSIVE" }]) expect(buildVersionEvaluationMatrix([{ ...version, decision: { ...decision, ...patch } }], true)?.cells[0]?.result).toBe("UNKNOWN");
  });
  it("bounds options and includes every criterion for each version without exposing prompts", () => {
    const input = Array.from({ length: 20 }, (_, i) => ({ ...version, version_number: i + 1, system_prompt: "private prompt" }));
    const matrix = buildVersionEvaluationMatrix(input, true);
    expect(matrix?.options).toHaveLength(12);
    expect(matrix?.cells).toHaveLength(36);
    expect(JSON.stringify(matrix)).not.toContain("private prompt");
    expect(buildVersionEvaluationMatrix([], true)).toBeNull();
  });
});