import { describe, it, expect } from "vitest";
import { approvalRefusal, separationOfDuties, toolActionHash, validateApprovalClaims, type ToolAction } from "./approval-assertion";
import { canonicalRequestHash, verifyDelegationToken, DELEGATION_AUDIENCE, type IssuerKey } from "./delegation-token";

const ID = "3f0c9a52-6f0e-4c1b-9a54-0d2f6a1b7c11";
const action: ToolAction = {
  application_id: "be9d9fe3-29ae-436b-ae32-1f3c627c5b25", tenant_binding_id: "11111111-1111-4111-8111-111111111111",
  tool: "write-off-debt", risk_class: "R3", input: { account: "A-1", amount: 120.5 }, requested_by: "agent_7", task_id: null,
};
const code = (r: { ok: boolean; code?: string }) => (r.ok ? "OK" : r.code);

describe("tool action fingerprint", () => {
  it("is stable across key order and is lowercase hex SHA-256", async () => {
    const a = await toolActionHash(action);
    const b = await toolActionHash({ ...action, input: { amount: 120.5, account: "A-1" } });
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(b).toBe(a);
  });
  it("changes when anything a human is asked to approve changes", async () => {
    const base = await toolActionHash(action);
    const variants: ToolAction[] = [
      { ...action, input: { account: "A-1", amount: 120.51 } }, { ...action, tool: "refund-order" }, { ...action, risk_class: "R2" },
      { ...action, requested_by: "agent_8" }, { ...action, tenant_binding_id: "22222222-2222-4222-8222-222222222222" },
      { ...action, application_id: "db4dd36c-6bcf-461f-9ade-2eac8545bbe6" }, { ...action, task_id: ID },
    ];
    for (const v of variants) expect(await toolActionHash(v)).not.toBe(base);
  });
});

describe("separation of duties", () => {
  it("lets a different person decide", () => { expect(separationOfDuties("agent_7", "supervisor_2")).toBeNull(); });
  it("refuses the requester, ignoring case and surrounding spaces", () => {
    expect(separationOfDuties("agent_7", "agent_7")).toMatchObject({ status: 403, code: "APPROVAL_SELF_APPROVAL" });
    expect(separationOfDuties("Agent_7 ", " agent_7")).toMatchObject({ code: "APPROVAL_SELF_APPROVAL" });
  });
  it("fails closed when the requester was never recorded", () => {
    for (const r of [null, undefined, "", "  "]) expect(separationOfDuties(r, "supervisor_2")).toMatchObject({ status: 403, code: "APPROVAL_REQUESTER_UNKNOWN" });
  });
});

describe("approval assertion claims", () => {
  const H = "a".repeat(64);
  const expected = { executionId: ID, decision: "approve" as const, recordedActionHash: H, recomputedActionHash: H };
  const claims = { approval_id: ID, decision: "approve", action_hash: H };
  it("accepts an assertion for this call, this decision and the recorded action", () => {
    expect(validateApprovalClaims(claims, expected)).toEqual({ ok: true, approve: true, actionHash: H });
    expect(validateApprovalClaims({ ...claims, decision: "reject" }, { ...expected, decision: "reject" })).toMatchObject({ ok: true, approve: false });
  });
  it("refuses an assertion signed for another call", () => {
    expect(code(validateApprovalClaims({ ...claims, approval_id: "9f0c9a52-6f0e-4c1b-9a54-0d2f6a1b7c11" }, expected))).toBe("APPROVAL_TARGET_MISMATCH");
  });
  it("refuses an approval assertion used to reject, and the reverse", () => {
    expect(code(validateApprovalClaims(claims, { ...expected, decision: "reject" }))).toBe("APPROVAL_DECISION_MISMATCH");
    expect(code(validateApprovalClaims({ ...claims, decision: "reject" }, expected))).toBe("APPROVAL_DECISION_MISMATCH");
  });
  it("refuses when the signed action is not the recorded action", () => {
    expect(validateApprovalClaims({ ...claims, action_hash: "b".repeat(64) }, expected)).toMatchObject({ status: 409, code: "APPROVAL_ACTION_MISMATCH" });
  });
  it("refuses when the record no longer matches its own fingerprint, or has none", () => {
    expect(code(validateApprovalClaims(claims, { ...expected, recomputedActionHash: "c".repeat(64) }))).toBe("APPROVAL_ACTION_MISMATCH");
    expect(code(validateApprovalClaims(claims, { ...expected, recordedActionHash: null }))).toBe("APPROVAL_ACTION_MISMATCH");
  });
  it("refuses missing or malformed claims", () => {
    for (const c of [{ ...claims, approval_id: undefined }, { ...claims, approval_id: "nope" }, { ...claims, decision: "maybe" }, { ...claims, decision: true },
      { ...claims, action_hash: undefined }, { ...claims, action_hash: H.toUpperCase() }, {}])
      expect(validateApprovalClaims(c as Record<string, unknown>, expected)).toMatchObject({ status: 401, code: "APPROVAL_CLAIMS_INVALID" });
  });
});

describe("approval outcome mapping", () => {
  it("passes a recorded decision and its retry", () => { expect(approvalRefusal("DECIDED")).toBeNull(); expect(approvalRefusal("IDEMPOTENT_REPLAY")).toBeNull(); });
  it("maps each refusal to its status", () => {
    expect(approvalRefusal("APPROVAL_NOT_FOUND")).toMatchObject({ status: 404 });
    expect(approvalRefusal("APPROVAL_ALREADY_DECIDED")).toMatchObject({ status: 409 });
    expect(approvalRefusal("APPROVAL_SELF_APPROVAL")).toMatchObject({ status: 403 });
    expect(approvalRefusal("APPROVAL_ISSUER_NOT_AUTHORISED")).toMatchObject({ status: 403 });
    expect(approvalRefusal("DELEGATION_TOKEN_REPLAYED")).toMatchObject({ status: 401 });
  });
  it("fails closed on a missing or unknown outcome", () => {
    for (const o of [null, undefined, "", "APPROVED", "SOMETHING_NEW"]) expect(approvalRefusal(o)).toMatchObject({ status: 503, code: "APPROVAL_UNAVAILABLE" });
  });
});

describe("token purpose", () => {
  const NOW = 1_800_000_000_000;
  const b64 = (b: Uint8Array | string) => {
    const bytes = typeof b === "string" ? new TextEncoder().encode(b) : b;
    let s = ""; for (const x of bytes) s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  async function setup(extra: Record<string, unknown>) {
    const kp = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
    const body = { decision: "approve" };
    const requestHash = await canonicalRequestHash(body);
    const claims = { iss: "collect-os-backend", aud: DELEGATION_AUDIENCE, sub: "supervisor_2", tenant_ref: "tenant_1", product_key: "collect-os",
      request_hash: requestHash, jti: "jti-0123456789abcdef", iat: NOW / 1000 - 5, exp: NOW / 1000 + 60, ...extra };
    const input = `${b64(JSON.stringify({ alg: "ES256", kid: "key-1", typ: "JWT" }))}.${b64(JSON.stringify(claims))}`;
    const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, kp.privateKey, new TextEncoder().encode(input));
    const row: IssuerKey = { id: "issuer-1", algorithm: "ES256", public_key_jwk: await crypto.subtle.exportKey("jwk", kp.publicKey), status: "ACTIVE" };
    return { token: `${input}.${b64(new Uint8Array(sig))}`, opts: { now: NOW, requestHash, resolveKey: async () => row } };
  }
  it("an approval assertion can never start a run", async () => {
    const f = await setup({ purpose: "tool_approval", approval_id: ID, decision: "approve", action_hash: "a".repeat(64) });
    expect(await verifyDelegationToken(f.token, f.opts)).toMatchObject({ ok: false, status: 403, code: "DELEGATION_PURPOSE_MISMATCH" });
    expect(await verifyDelegationToken(f.token, { ...f.opts, purpose: "execution" })).toMatchObject({ ok: false, code: "DELEGATION_PURPOSE_MISMATCH" });
  });
  it("a run token can never decide an approval", async () => {
    for (const extra of [{}, { purpose: "execution" }, { purpose: "anything" }]) {
      const f = await setup(extra);
      expect(await verifyDelegationToken(f.token, { ...f.opts, purpose: "tool_approval" })).toMatchObject({ ok: false, code: "DELEGATION_PURPOSE_MISMATCH" });
    }
  });
  it("exposes the extra claims only for a verified approval assertion", async () => {
    const f = await setup({ purpose: "tool_approval", approval_id: ID, decision: "approve", action_hash: "a".repeat(64) });
    const r = await verifyDelegationToken(f.token, { ...f.opts, purpose: "tool_approval" });
    expect(r).toMatchObject({ ok: true, claims: { approval_id: ID, decision: "approve" }, value: { actorRef: "supervisor_2" } });
    const run = await setup({});
    const rr = await verifyDelegationToken(run.token, run.opts);
    expect(rr.ok && "claims" in rr).toBe(false);
  });
});
