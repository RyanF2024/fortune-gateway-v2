// Build 13.4: delegated external human approval. Pure rules, no database access.
// A supervisor in a first-party product decides a pending tool call with a signed assertion: a delegation
// token with purpose "tool_approval", bound to one tool call, one decision and the exact recorded action.
// The assertion proves which registered key vouches for the supervisor; it grants nothing until the recorded
// tenant binding, the unchanged action and separation of duties have been checked against the database.
import { canonicalJson } from "./delegation-token";

export const APPROVAL_PURPOSE = "tool_approval";
export const APPROVAL_DECISIONS = ["approve", "reject"] as const;
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];
type Refusal = { ok: false; status: number; code: string; message: string };
const refuse = (status: number, code: string, message: string): Refusal => ({ ok: false, status, code, message });
const HASH = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ToolAction = {
  application_id: string; tenant_binding_id: string | null; tool: string; risk_class: string;
  input: unknown; requested_by: string | null; task_id: string | null;
};

/** SHA-256 (hex) of the canonical form of exactly what a human is asked to approve. */
export async function toolActionHash(a: ToolAction): Promise<string> {
  const canonical = canonicalJson({
    application_id: a.application_id, tenant_binding_id: a.tenant_binding_id, tool: a.tool, risk_class: a.risk_class,
    input: a.input ?? {}, requested_by: a.requested_by, task_id: a.task_id,
  });
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The requester may never decide their own request. An unknown requester fails closed. */
export function separationOfDuties(requesterRef: string | null | undefined, approverRef: string): Refusal | null {
  if (!requesterRef?.trim()) return refuse(403, "APPROVAL_REQUESTER_UNKNOWN", "This tool call has no recorded requester, so separation of duties cannot be shown. A Gateway admin must decide it.");
  if (requesterRef.trim().toLowerCase() === approverRef.trim().toLowerCase())
    return refuse(403, "APPROVAL_SELF_APPROVAL", "The person who requested this tool call cannot approve or reject it.");
  return null;
}

/** Checks the approval-specific claims of an already verified assertion against the call and the request body. */
export function validateApprovalClaims(
  claims: Record<string, unknown>,
  expected: { executionId: string; decision: ApprovalDecision; recordedActionHash: string | null; recomputedActionHash: string },
): { ok: true; approve: boolean; actionHash: string } | Refusal {
  const id = claims["approval_id"];
  if (typeof id !== "string" || !UUID.test(id)) return refuse(401, "APPROVAL_CLAIMS_INVALID", "The assertion needs an approval_id claim naming the tool call.");
  if (id.toLowerCase() !== expected.executionId.toLowerCase()) return refuse(403, "APPROVAL_TARGET_MISMATCH", "The assertion was signed for a different tool call.");
  const decision = claims["decision"];
  if (typeof decision !== "string" || !(APPROVAL_DECISIONS as readonly string[]).includes(decision))
    return refuse(401, "APPROVAL_CLAIMS_INVALID", "The assertion needs a decision claim of 'approve' or 'reject'.");
  if (decision !== expected.decision) return refuse(403, "APPROVAL_DECISION_MISMATCH", "The assertion was signed for a different decision than the request asks for.");
  const hash = claims["action_hash"];
  if (typeof hash !== "string" || !HASH.test(hash)) return refuse(401, "APPROVAL_CLAIMS_INVALID", "The assertion needs an action_hash claim (lowercase hex SHA-256).");
  // The supervisor signed what they were shown; the record must still say exactly that.
  if (!expected.recordedActionHash || expected.recordedActionHash !== expected.recomputedActionHash || hash !== expected.recordedActionHash)
    return refuse(409, "APPROVAL_ACTION_MISMATCH", "The assertion does not match the recorded action. Nothing was decided.");
  return { ok: true, approve: decision === "approve", actionHash: hash };
}

/** Maps the atomic decision result to the caller-facing answer. Anything unrecognised fails closed. */
export function approvalRefusal(outcome: string | null | undefined): { status: number; code: string; message: string } | null {
  switch (outcome) {
    case "DECIDED": case "IDEMPOTENT_REPLAY": return null;
    case "APPROVAL_NOT_FOUND": return { status: 404, code: outcome, message: "No such tool call is waiting for this tenant." };
    case "APPROVAL_ALREADY_DECIDED": return { status: 409, code: outcome, message: "This tool call was already decided." };
    case "APPROVAL_ACTION_MISMATCH": return { status: 409, code: outcome, message: "The assertion does not match the recorded action. Nothing was decided." };
    case "APPROVAL_SELF_APPROVAL": return { status: 403, code: outcome, message: "The person who requested this tool call cannot approve or reject it." };
    case "APPROVAL_REQUESTER_UNKNOWN": return { status: 403, code: outcome, message: "This tool call has no recorded requester; a Gateway admin must decide it." };
    case "APPROVAL_ISSUER_NOT_AUTHORISED": return { status: 403, code: outcome, message: "This issuer key is not enabled to sign approvals." };
    case "APPROVAL_CLAIMS_INVALID": return { status: 401, code: outcome, message: "The assertion is missing a required claim." };
    case "DELEGATION_TOKEN_REPLAYED": return { status: 401, code: outcome, message: "This assertion has already been used." };
    case "DELEGATION_ISSUER_REVOKED": return { status: 401, code: outcome, message: "This delegation issuer key has been revoked." };
    case "DELEGATION_TOKEN_EXPIRED": return { status: 401, code: outcome, message: "The assertion has expired." };
    case "TENANT_BINDING_NOT_FOUND": return { status: 403, code: outcome, message: "No active tenant binding exists for this tenant reference." };
    default: return { status: 503, code: "APPROVAL_UNAVAILABLE", message: "The decision could not be recorded; nothing was decided." };
  }
}
