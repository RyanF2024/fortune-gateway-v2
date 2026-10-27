import { describe, it, expect, vi } from "vitest";
import { ACTIONS, runAcceptActionSchema, validateSpec } from "./contracts";
import { acceptReviewReason } from "./accept-readiness";
import { submitRunAcceptReview } from "../accept/review.server";
import { buildRunExperience } from "./build";

const taskId = "11111111-1111-4111-8111-111111111111";
const versionId = "22222222-2222-4222-8222-222222222222";
const now = Date.parse("2026-10-27T15:00:00Z");
const assurance = { verdict: "APPROVE", risk: "MEDIUM", assurance_level: "A1", created_at: "2026-10-27T14:00:00Z" };
const policy = { allowed_modes: ["SHADOW"], prohibited_change_classes: [], minimum_assurance_level: "A1", evidence_max_age_hours: 24 };

describe("ACCEPT review action contract", () => {
  it("allows only task identity and the exact registered action version", () => {
    const cmd = { action: "accept.submit_review_request", actionVersion: 1, taskId };
    expect(runAcceptActionSchema.safeParse(cmd).success).toBe(true);
    for (const extra of [{ versionId }, { organizationId: taskId }, { risk: "LOW" }, { deploymentMode: "FULL" }, { approved: true }, { handler: "accept_issue_permit" }]) expect(runAcceptActionSchema.safeParse({ ...cmd, ...extra }).success).toBe(false);
    expect(runAcceptActionSchema.safeParse({ ...cmd, actionVersion: 2 }).success).toBe(false);
    expect(ACTIONS["accept.submit_review_request"].grantsLiveAuthority).toBe(false);
  });
  it("keeps zero-traffic shadow scope immutable in the display contract", () => {
    const spec = buildRunExperience({ id: taskId, status: "COMPLETED", output: [] }, [], []);
    const block = { kind: "acceptAction", action: "accept.submit_review_request", actionVersion: 1, availability: "AVAILABLE", reason: "", versionId, versionNumber: 1, deploymentMode: "SHADOW", trafficPercent: 0, request: null };
    expect(validateSpec({ ...spec, blocks: [...spec.blocks, block] }).ok).toBe(true);
    expect(validateSpec({ ...spec, blocks: [...spec.blocks, { ...block, trafficPercent: 5 }] }).ok).toBe(false);
    expect(validateSpec({ ...spec, blocks: [...spec.blocks, { ...block, deploymentMode: "FULL" }] }).ok).toBe(false);
  });
  it("requires explicit APPROVE, not grandfathered or missing evidence", () => {
    for (const verdict of ["GRANDFATHERED", "BLOCK", "MANUAL_REVIEW", "INCONCLUSIVE"]) expect(acceptReviewReason({ ...assurance, verdict }, policy, null, now)).toContain("explicit ASSURE APPROVE");
    expect(acceptReviewReason(null, policy, null, now)).toContain("explicit ASSURE APPROVE");
    expect(acceptReviewReason(assurance, policy, null, now)).toBe("");
  });
  it("requires an active policy and refuses prohibited or unsupported review scope", () => {
    expect(acceptReviewReason(assurance, null, null, now)).toContain("No active");
    expect(acceptReviewReason(assurance, { ...policy, allowed_modes: ["FULL"] }, null, now)).toContain("does not allow");
    expect(acceptReviewReason(assurance, { ...policy, prohibited_change_classes: ["AGENT_CONFIGURATION"] }, null, now)).toContain("does not allow");
  });
  it("refuses protected risk", () => expect(acceptReviewReason({ ...assurance, risk: "PROTECTED" }, policy, null, now)).toContain("protected"));
  it("requires the policy's assurance level", () => expect(acceptReviewReason(assurance, { ...policy, minimum_assurance_level: "A2" }, null, now)).toContain("More assurance"));
  it("rejects expired and future evidence at the exact policy boundary", () => {
    expect(acceptReviewReason({ ...assurance, created_at: new Date(now - 86400000).toISOString() }, policy, null, now)).toBe("");
    expect(acceptReviewReason({ ...assurance, created_at: new Date(now - 86400001).toISOString() }, policy, null, now)).toContain("stale");
    expect(acceptReviewReason({ ...assurance, created_at: new Date(now + 1).toISOString() }, policy, null, now)).toContain("stale");
  });
  it("blocks frozen and shadow-disallowed agents", () => {
    expect(acceptReviewReason(assurance, policy, { frozen: true, allowed_modes: ["SHADOW"] }, now)).toContain("frozen");
    expect(acceptReviewReason(assurance, policy, { frozen: false, allowed_modes: ["FULL"] }, now)).toContain("not allowed");
  });
  it("delegates only the task ID to the atomic RLS handler and returns canonical read-back", async () => {
    const result = { requestId: taskId, versionId, status: "SUBMITTED", reused: false };
    const caller = { rpc: vi.fn(async () => ({ data: result, error: null })) };
    expect(await submitRunAcceptReview(caller, taskId)).toEqual(result);
    expect(caller.rpc).toHaveBeenCalledExactlyOnceWith("submit_run_accept_review", { _task_id: taskId });
  });
  it("propagates revoked authority and never reports submission success", async () => {
    await expect(submitRunAcceptReview({ rpc: async () => ({ data: null, error: { message: "Developer rights are required" } }) }, taskId)).rejects.toThrow("Developer rights");
  });
  it("returns the original request on a repeated submission", async () => {
    const result = { requestId: taskId, versionId, status: "CANCELLED", reused: true };
    expect(await submitRunAcceptReview({ rpc: async () => ({ data: result, error: null }) }, taskId)).toEqual(result);
  });
});