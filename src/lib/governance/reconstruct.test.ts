import { describe, expect, it } from "vitest";
import { reconstructDecision, type ReconstructInput } from "./reconstruct";

const V = "11111111-1111-1111-1111-111111111111", P = "permit-1", POL = "pol-1", T = "tgt-1";
const gov = (): ReconstructInput => ({
  task: { id: "task", created_at: "2026-10-01T10:00:00Z", status: "COMPLETED", agent_id: "agent", api_key_id: "key12345678", application_id: "app", selected_model_id: "m1", fabric_policy_id: POL, metadata: { agent_version_id: V } },
  decisions: [{ id: "d1", rule: "FABRIC", reason: "policy", selected_model_id: "m1", execution_policy_id: POL, execution_target_id: T, dispatched_target_id: T, created_at: "2026-10-01T10:00:00Z" }],
  attempts: [{ id: "a1", attempt_number: 1, status: "COMPLETED", model_id: "m1", execution_target_id: T, parent_execution_id: null, routing_decision_id: "d1", dispatch_evidence: { policy_id: POL, policy_version: 3, permit_id: P } }],
  version: { id: V, agent_id: "agent", version_number: 2 }, activeVersionId: V,
  permits: [{ id: P, agent_id: "agent", version_id: V, issued_at: "2026-09-01T00:00:00Z", expires_at: "2026-12-01T00:00:00Z", revoked_at: null, deployment_mode: "FULL" }],
  policies: [{ id: POL, version: 3, active: true }],
  assure: [{ verdict: "APPROVE", created_at: "2026-09-15T00:00:00Z", version_id: V }],
  evals: [], eventCount: 4, now: "2026-10-27T00:00:00Z",
});
const sec = (r: ReturnType<typeof reconstructDecision>, k: string) => r.sections.find((s) => s.key === k)!;

describe("decision evidence reconstruction", () => {
  it("a fully evidenced governed run is consistent, and never grants authority", () => {
    const r = reconstructDecision(gov());
    expect(r.compliance.state).toBe("CONSISTENT_WITH_RECORDED_CONDITIONS");
    expect(r.grantsAuthority).toBe(false);
  });
  it("a governed attempt with no permit is a contradiction", () => {
    const i = gov(); i.attempts[0]!.dispatch_evidence = { policy_id: POL, policy_version: 3 };
    const r = reconstructDecision(i);
    expect(sec(r, "authorisation").status).toBe("BLOCKED");
    expect(r.compliance.state).toBe("CONTRADICTED");
  });
  it("a permit for another version is a contradiction", () => {
    const i = gov(); i.permits[0]!.version_id = "other";
    expect(reconstructDecision(i).compliance.state).toBe("CONTRADICTED");
  });
  it("a permit revoked after the run is a later change, not a past violation", () => {
    const i = gov(); i.permits[0]!.revoked_at = "2026-10-10T00:00:00Z";
    const r = reconstructDecision(i);
    expect(sec(r, "authorisation").status).toBe("VERIFIED");
    expect(r.laterChanges.some((c) => c.what.includes("revoked"))).toBe(true);
  });
  it("assurance recorded only after the run does not cover it", () => {
    const i = gov(); i.assure = [{ verdict: "APPROVE", created_at: "2026-10-05T00:00:00Z", version_id: V }];
    const r = reconstructDecision(i);
    expect(sec(r, "assurance").status).toBe("UNTESTED");
    expect(r.compliance.state).toBe("CONTRADICTED");
  });
  it("a governed attempt on a different target than decided is a contradiction", () => {
    const i = gov(); i.attempts[0]!.execution_target_id = "elsewhere";
    expect(sec(reconstructDecision(i), "execution").status).toBe("BLOCKED");
  });
  it("a run without a recorded version cannot establish compliance", () => {
    const i = gov(); i.task.metadata = {}; i.task.fabric_policy_id = null; i.decisions[0]!.execution_policy_id = null; i.attempts[0]!.dispatch_evidence = null;
    const r = reconstructDecision(i);
    expect(sec(r, "configuration").status).toBe("INSUFFICIENT_EVIDENCE");
    expect(r.compliance.state).toBe("CANNOT_ESTABLISH");
  });
  it("missing outcome evaluation is insufficient evidence, never verified", () => {
    expect(sec(reconstructDecision(gov()), "outcome").status).toBe("INSUFFICIENT_EVIDENCE");
  });
  it("a policy edited since the run is reported as a later change", () => {
    const i = gov(); i.policies[0]!.version = 4;
    expect(reconstructDecision(i).laterChanges.length).toBeGreaterThan(0);
  });
});
