import { describe, expect, it } from "vitest";
import { buildRunExperience, resultState } from "./build";
import { resolveInteraction, validateSpec, LIMITS } from "./contracts";

const id = "11111111-1111-4111-8111-111111111111";
const task = { id, status: "COMPLETED", output: [{ role: "assistant", content: "OK" }], input_snapshot: [{ role: "user", content: "SECRET PROMPT" }] } as any;
const execs: any[] = [{ attempt_number: 1, status: "COMPLETED", actual_cost: 0.001, total_tokens: 10, latency_ms: 50 }];
const tech = { definition_key: "technical", definition_version: 1, method: "DETERMINISTIC", status: "COMPLETED", conclusion: "PASS", dimensions: [{ dimension: "technical_correctness", result: "PASS", critical: true, note: "" }] } as any;

describe("experience fabric contracts", () => {
  it("builds a valid spec from a canonical run", () => expect(validateSpec(buildRunExperience(task, execs, [tech])).ok).toBe(true));
  it("technical success alone is not a successful outcome", () => {
    const s = buildRunExperience(task, execs, [tech]);
    expect(s.resultState).toBe("COMPLETED");
    expect(s.outcomeState).toBe("INCONCLUSIVE");
  });
  it("missing evaluation is shown as MISSING, never verified", () => {
    const ev = buildRunExperience(task, execs, []).blocks.find((b) => b.kind === "evidence") as any;
    expect(ev.items.find((i: any) => i.label === "Technical check").state).toBe("MISSING");
  });
  it("never discloses the input prompt", () => expect(JSON.stringify(buildRunExperience(task, execs, []))).not.toContain("SECRET PROMPT"));
  it("unknown Fabric cost is null, not zero", () => {
    const t = buildRunExperience(task, [{ ...execs[0], actual_cost: 0, dispatch_evidence: { cost_known: false } }], []).blocks.find((b) => b.kind === "table") as any;
    expect(t.rows[0].cost_usd).toBeNull();
  });
  it("rejects unknown renderer kinds", () => {
    const s: any = buildRunExperience(task, execs, []);
    s.blocks.push({ kind: "html", html: "<script>alert(1)</script>" });
    expect(validateSpec(s)).toMatchObject({ ok: false, reason: "INVALID_SPEC" });
  });
  it("rejects injected extra fields such as approved:true", () => expect(validateSpec({ ...buildRunExperience(task, execs, []), approved: true }).ok).toBe(false));
  it("rejects table rows referencing undeclared fields", () => {
    const s: any = buildRunExperience(task, execs, []);
    s.blocks[1].rows.push({ secret: "x" });
    expect(validateSpec(s).ok).toBe(false);
  });
  it("rejects external or script links", () => {
    const s: any = buildRunExperience(task, execs, []);
    s.blocks[2].items[0].ref = "javascript:alert(1)";
    expect(validateSpec(s).ok).toBe(false);
  });
  it("blocks oversized specs", () => {
    const s: any = buildRunExperience(task, execs, []);
    s.blocks[0].sections[0].body = "x".repeat(LIMITS.specBytes + 1);
    expect(validateSpec(s)).toMatchObject({ ok: false, reason: "SPEC_TOO_LARGE" });
  });
  it("rejects unknown interactions/actions", () => {
    expect(resolveInteraction("deploy.production").ok).toBe(false);
    expect(resolveInteraction("__proto__").ok).toBe(false);
    expect(resolveInteraction("table.sort").ok).toBe(true);
  });
  it("represents failed, partial and unavailable results", () => {
    expect(resultState(null)).toBe("UNAVAILABLE");
    expect(resultState({ id, status: "FAILED" })).toBe("FAILED");
    expect(resultState({ id, status: "COMPLETED", output: [] })).toBe("PARTIAL");
  });
});
