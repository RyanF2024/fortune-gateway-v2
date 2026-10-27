// Build 03: policy scope checks — organisation, application and agent.
import { describe, expect, it } from "vitest";
import { FabricBlocked, resolveExecutionPolicy, rolloutEnabled, policySchema } from "./dispatch-policy";

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "22222222-2222-4222-8222-222222222222";
const APP = "33333333-3333-4333-8333-333333333333";
const OTHER_APP = "44444444-4444-4444-8444-444444444444";
const AGENT = "55555555-5555-4555-8555-555555555555";
const OTHER_AGENT = "66666666-6666-4666-8666-666666666666";
const TARGET = "77777777-7777-4777-8777-777777777777";
let n = 0;
const policy = (o: Record<string, unknown> = {}) => ({
  id: `88888888-8888-4888-8888-${String(++n).padStart(12, "0")}`,
  organization_id: ORG, application_id: null, agent_id: null, mode: "LOCAL_ONLY",
  allowed_target_ids: [TARGET], explicit_target_id: null, allow_managed_fallback: false,
  version: 1, active: true, max_output_tokens: 1024, max_task_cost_usd: null,
  constraints: { privacyClass: "PRIVATE", residencyRegion: "ZA" }, ...o,
});
const scope = { org: ORG, app: APP, agent: AGENT };
const safety = { version: 1, input_contract: "SUPPLIED_MESSAGES_ONLY", data_target_ids: [TARGET], allow_external_transfer: false, max_attempts: 1, max_fallbacks: 0, deadline_ms: 5000 };
describe("ADMIN hybrid rule contract", () => {
  it("accepts an explicit single-attempt rule with a task ceiling", () => expect(policySchema.safeParse(policy({ hybrid_safety: safety, max_task_cost_usd: 1 })).success).toBe(true));
  it("refuses a data destination outside the allowed target set", () => expect(policySchema.safeParse(policy({ hybrid_safety: { ...safety, data_target_ids: [OTHER_ORG] }, max_task_cost_usd: 1 })).success).toBe(false));
  it("requires a spending ceiling", () => expect(policySchema.safeParse(policy({ hybrid_safety: safety })).success).toBe(false));
  it("local-only rule cannot grant external transfer", () => expect(policySchema.safeParse(policy({ hybrid_safety: { ...safety, allow_external_transfer: true }, max_task_cost_usd: 1 })).success).toBe(false));
  it("single-attempt rule cannot advertise managed fallback", () => expect(policySchema.safeParse(policy({ mode: "LOCAL_PREFERRED", hybrid_safety: safety, allow_managed_fallback: true, max_task_cost_usd: 1 })).success).toBe(false));
});

describe("organisation check", () => {
  it("ignores another organisation's policy", () => {
    expect(resolveExecutionPolicy([policy({ organization_id: OTHER_ORG })], scope)).toBeNull();
  });
  it("uses an org-wide policy for its own organisation", () => {
    const p = policy();
    expect(resolveExecutionPolicy([p], scope)?.id).toBe(p.id);
  });
  it("ignores inactive policies", () => {
    expect(resolveExecutionPolicy([policy({ active: false })], scope)).toBeNull();
  });
});

describe("application check", () => {
  it("ignores a policy for a different application", () => {
    expect(resolveExecutionPolicy([policy({ application_id: OTHER_APP })], scope)).toBeNull();
  });
  it("application policy wins over org-wide policy", () => {
    const app = policy({ application_id: APP });
    expect(resolveExecutionPolicy([policy(), app], scope)?.id).toBe(app.id);
  });
});

describe("agent check", () => {
  it("ignores a policy for a different agent", () => {
    expect(resolveExecutionPolicy([policy({ agent_id: OTHER_AGENT })], scope)).toBeNull();
  });
  it("agent policy is not applied to requests without an agent", () => {
    expect(resolveExecutionPolicy([policy({ agent_id: AGENT })], { ...scope, agent: null })).toBeNull();
  });
  it("agent policy wins over application and org policies", () => {
    const agent = policy({ agent_id: AGENT, application_id: APP });
    expect(resolveExecutionPolicy([policy(), policy({ application_id: APP }), agent], scope)?.id).toBe(agent.id);
  });
  it("two policies at the same level are refused as ambiguous", () => {
    expect(() => resolveExecutionPolicy([policy({ agent_id: AGENT }), policy({ agent_id: AGENT })], scope))
      .toThrow(new FabricBlocked("POLICY_AMBIGUOUS"));
  });
  it("contradictory policy is refused (LOCAL_ONLY with managed fallback)", () => {
    expect(() => resolveExecutionPolicy([policy({ allow_managed_fallback: true })], scope))
      .toThrow(new FabricBlocked("POLICY_INVALID"));
  });
});

describe("rollout allowlist matches org, app and agent exactly", () => {
  const env = (list: unknown) => ({ EXECUTION_FABRIC_DISPATCH: "true", EXECUTION_FABRIC_ALLOWLIST: JSON.stringify(list) });
  it("allows the exact scope", () => {
    expect(rolloutEnabled(env([scope]), scope)).toBe(true);
  });
  it.each([
    ["organisation", { ...scope, org: OTHER_ORG }],
    ["application", { ...scope, app: OTHER_APP }],
    ["agent", { ...scope, agent: OTHER_AGENT }],
  ])("refuses a different %s", (_, entry) => {
    expect(rolloutEnabled(env([entry]), scope)).toBe(false);
  });
  it("is off without the dispatch flag", () => {
    expect(rolloutEnabled({ EXECUTION_FABRIC_ALLOWLIST: JSON.stringify([scope]) }, scope)).toBe(false);
  });
  it("is off with a malformed allowlist", () => {
    expect(rolloutEnabled({ EXECUTION_FABRIC_DISPATCH: "true", EXECUTION_FABRIC_ALLOWLIST: "{bad" }, scope)).toBe(false);
  });
});
