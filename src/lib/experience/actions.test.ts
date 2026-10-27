import { describe, expect, it, vi } from "vitest";
import { runAssureActionSchema, validateSpec } from "./contracts";
import { buildRunExperience } from "./build";

vi.mock("@/lib/assure/version.server", () => ({ checkAgentVersion: vi.fn(async () => ({ id: "decision", verdict: "APPROVE" })) }));
import { checkAgentVersion } from "@/lib/assure/version.server";
import { executeRunAssure, runVersionBinding } from "./actions.server";

const taskId = "11111111-1111-4111-8111-111111111111";
const orgId = "22222222-2222-4222-8222-222222222222";
const agentId = "33333333-3333-4333-8333-333333333333";
const versionId = "44444444-4444-4444-8444-444444444444";
const task = { organization_id: orgId, agent_id: agentId, metadata: { agent_version_id: versionId } };
const caller = (data: unknown, error: unknown = null) => {
  const q: any = { select: vi.fn(() => q), eq: vi.fn(() => q), maybeSingle: vi.fn(async () => ({ data, error })) };
  return { from: vi.fn(() => q) };
};

describe("run ASSURE action boundary", () => {
  it("resolves the recorded version, never the current live version", () => {
    expect(runVersionBinding({ ...task, metadata: { ...task.metadata, active_version_id: taskId } })).toEqual({ organizationId: orgId, agentId, versionId });
  });
  it("blocks runs without a recorded agent version", async () => {
    expect(runVersionBinding({ ...task, metadata: {} })).toBeNull();
    await expect(executeRunAssure(caller({ ...task, metadata: {} }), "user", taskId)).rejects.toThrow("no recorded agent version");
  });
  it("blocks inaccessible runs before invoking ASSURE", async () => {
    const fn = vi.mocked(checkAgentVersion); fn.mockClear();
    await expect(executeRunAssure(caller(null), "user", taskId)).rejects.toThrow("access denied");
    expect(fn).not.toHaveBeenCalled();
  });
  it("passes the canonical tenant, agent and exact version to the governed handler", async () => {
    const db = caller(task);
    await executeRunAssure(db, "user", taskId);
    expect(checkAgentVersion).toHaveBeenLastCalledWith(db, "user", versionId, { organizationId: orgId, agentId, versionId });
  });
  it("rejects caller-supplied version ids and handler overrides", () => {
    const cmd = { action: "assure.check_run_version", actionVersion: 1, taskId };
    expect(runAssureActionSchema.safeParse(cmd).success).toBe(true);
    expect(runAssureActionSchema.safeParse({ ...cmd, versionId }).success).toBe(false);
    expect(runAssureActionSchema.safeParse({ ...cmd, handler: "activate_agent_version" }).success).toBe(false);
    expect(runAssureActionSchema.safeParse({ ...cmd, action: "accept.approve" }).success).toBe(false);
    expect(runAssureActionSchema.safeParse({ ...cmd, actionVersion: 2 }).success).toBe(false);
  });
  it("rejects unregistered persistent blocks and permission injections", () => {
    const spec = buildRunExperience({ id: taskId, status: "COMPLETED", output: [] }, [], []);
    const block = { kind: "action", action: "assure.check_run_version", actionVersion: 1, availability: "AVAILABLE", reason: "", versionId, versionNumber: 1, decision: null };
    expect(validateSpec({ ...spec, blocks: [...spec.blocks, block] }).ok).toBe(true);
    expect(validateSpec({ ...spec, blocks: [...spec.blocks, { ...block, approved: true }] }).ok).toBe(false);
    expect(validateSpec({ ...spec, blocks: [...spec.blocks, { ...block, action: "deploy" }] }).ok).toBe(false);
  });
});