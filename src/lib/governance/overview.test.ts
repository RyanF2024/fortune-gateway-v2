import { describe, expect, it } from "vitest";
import { permittedRuns, ruleChanges } from "./overview";

const permit = { id: "p1", version_id: "v", agent_id: "a", issued_at: "2026-10-01T00:00:00Z", expires_at: "2026-10-20T00:00:00Z", revoked_at: null, deployment_mode: "FULL", decision_id: "d1" };
const attempt = (task: string, at: string, ev: unknown) => ({ task_id: task, attempt_number: 1, status: "COMPLETED", created_at: at, dispatch_evidence: ev });
const base = { permits: [permit], decisions: [{ id: "d1", policy_id: "ap", policy_version: 2 }], execPolicies: [{ id: "ep", version: 5, active: true }], acceptPolicies: [{ id: "ap", version: 2, status: "ACTIVE" }] };

describe("permitted runs", () => {
  it("only runs whose attempt recorded a permit are listed", () => {
    const r = permittedRuns({ ...base, attempts: [attempt("t1", "2026-10-05T00:00:00Z", { permit_id: "p1", policy_id: "ep", policy_version: 5 }), attempt("t2", "2026-10-05T00:00:00Z", { policy_id: "ep" }), attempt("t3", "2026-10-05T00:00:00Z", null)] });
    expect(r.map((x) => x.taskId)).toEqual(["t1"]);
  });
  it("shows the rule versions recorded at run time, and flags a later rule edit", () => {
    const [r] = permittedRuns({ ...base, attempts: [attempt("t1", "2026-10-05T00:00:00Z", { permit_id: "p1", policy_id: "ep", policy_version: 4 })] });
    expect(r!.execPolicy).toMatchObject({ version: 4, nowVersion: 5, changedSince: true });
    expect(r!.acceptPolicy).toMatchObject({ version: 2 });
  });
  it("a run outside the permit window is invalid at run time", () => {
    const [r] = permittedRuns({ ...base, attempts: [attempt("t1", "2026-10-25T00:00:00Z", { permit_id: "p1", policy_id: "ep", policy_version: 5 })] });
    expect(r!.permitState).toBe("INVALID_AT_RUN");
  });
  it("a permit revoked after the run stays valid for that run but shows revoked now", () => {
    const [r] = permittedRuns({ ...base, permits: [{ ...permit, revoked_at: "2026-10-10T00:00:00Z" }], attempts: [attempt("t1", "2026-10-05T00:00:00Z", { permit_id: "p1", policy_id: "ep", policy_version: 5 })] });
    expect(r!.permitState).toBe("VALID_AT_RUN");
    expect(r!.permitNow).toBe("REVOKED");
  });
  it("a missing recorded version stays unknown, never guessed from the live rule", () => {
    const [r] = permittedRuns({ ...base, attempts: [attempt("t1", "2026-10-05T00:00:00Z", { permit_id: "p1", policy_id: "ep" })] });
    expect(r!.execPolicy.version).toBeNull();
    expect(r!.execPolicy.changedSince).toBeNull();
  });
});

describe("rule changes", () => {
  it("lists only rule records, with from/to versions", () => {
    const r = ruleChanges([
      { id: "1", created_at: "x", entity_type: "execution_policy", entity_id: "e", action: "UPDATE", previous_state: { version: 1 }, new_state: { version: 2, active: true } },
      { id: "2", created_at: "x", entity_type: "agent", entity_id: "e", action: "UPDATE", previous_state: null, new_state: null },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: "Execution rule", fromVersion: 1, toVersion: 2, status: "ON" });
  });
});

import { impactScope } from "./overview";
describe("rule change impact preview", () => {
  it("ACCEPT and ASSURE changes check waiting approvals only", () => {
    expect(impactScope("accept_policy", null)).toMatchObject({ pending: true, failedRuns: false });
    expect(impactScope("assure_policy", "x")).toMatchObject({ pending: true, failedRuns: false });
  });
  it("editing an execution rule checks failed runs under it; a new one checks nothing", () => {
    expect(impactScope("execution_policy", "x")).toMatchObject({ pending: false, failedRuns: true });
    expect(impactScope("execution_policy", null)).toMatchObject({ pending: false, failedRuns: false });
  });
  it("context rules never guess an impact", () => {
    expect(impactScope("context_policy", "x")).toMatchObject({ pending: false, failedRuns: false });
  });
});
