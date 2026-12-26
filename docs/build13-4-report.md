# Build 13.4 — Delegated external human approval

Migration: `0092_delegated_tool_approval.sql` (additive).

## What exists now
- `POST /api/public/v1/approvals/{tool_execution_id}/decision` with body `{ "decision": "approve" | "reject", "note"? }`. The product's API key identifies the product backend; the supervisor is proven by a signed assertion in `X-Gateway-Delegation-Token`. No Gateway admin session or credential is involved.
- A supervisor assertion is a delegation token (ES256/EdDSA, at most 120 seconds, single use) with `purpose: "tool_approval"` and three extra claims: `approval_id` (the tool call), `decision`, and `action_hash` (the fingerprint returned when the call was recorded). `request_hash` binds it to the request body, so the note cannot be swapped.
- Purposes never substitute: an approval assertion cannot start a run or record a tool call, and a run token cannot decide an approval (`DELEGATION_PURPOSE_MISMATCH`).
- `delegation_issuers.approval_enabled` (default false): a key that signs runs cannot sign approvals unless it is switched on.
- `tool_executions` records `tenant_binding_id`, `tenant_ref`, `actor_ref` (requester), `action_hash`, and on decision `approver_ref`, `approval_issuer_id`, `approval_jti`, `approval_channel` (`GATEWAY_ADMIN` or `DELEGATED`).
- `tool_execution_guard`: the recorded action is frozen from insert, and a decided call cannot be decided or edited again.
- `decide_tool_execution_delegated` (service role only): under the row lock it rechecks state, the tenant binding, issuer status and approval permission, the action fingerprint and separation of duties, spends the assertion's JTI, records the decision, and writes the audit entry and a `TOOL_APPROVAL_DECIDED` event, all in one transaction. A repeat of the same assertion returns the recorded result.
- `/v1/tools/execute` on a first-party product application now requires a delegation token (single use) and records tenant and requester. Ordinary applications are unchanged. Tool calls a model requests during a delegated run record the same fields.
- The admin path (`decide_tool_execution`) keeps its ADMIN rule, now takes the row lock and records channel `GATEWAY_ADMIN`.
- SDK: `decideApproval(toolExecutionId, { decision, note? }, { delegationToken })`, never retried automatically.
- Tools screen: "requested by" and "decided by" columns.

## Refusals
`401 DELEGATION_TOKEN_REQUIRED`, `403 DELEGATION_PURPOSE_MISMATCH`, `401 APPROVAL_CLAIMS_INVALID`, `403 APPROVAL_TARGET_MISMATCH`, `403 APPROVAL_DECISION_MISMATCH`, `409 APPROVAL_ACTION_MISMATCH`, `403 APPROVAL_SELF_APPROVAL`, `403 APPROVAL_REQUESTER_UNKNOWN`, `403 APPROVAL_ISSUER_NOT_AUTHORISED`, `403 APPROVAL_NOT_DELEGABLE`, `404 APPROVAL_NOT_FOUND` (also another tenant's call), `409 APPROVAL_ALREADY_DECIDED`, `401 DELEGATION_TOKEN_REPLAYED`, `503 APPROVAL_UNAVAILABLE` (fail closed).

## Evidence
- `src/lib/runtime/approval-assertion.test.ts` (17 tests) and 3 SDK tests. Full suite: 39 files, 416 tests passing; typecheck clean.
- Live checks on 2026-12-25 and 2026-12-26 against the running app, COLLECT//OS development application, with temporary issuer keys, API keys, two tenant bindings and one R3 test tool:

| Case | Result |
| --- | --- |
| Tool call with no token, or with an approval-purpose token | Refused |
| Tool call for a tenant | 202 pending, tenant, requester and fingerprint recorded |
| Same tool-call token twice | 401 replayed |
| Decision with no assertion, or with a run token | Refused |
| Requester deciding their own call (case-insensitive) | 403 APPROVAL_SELF_APPROVAL |
| Supervisor from another tenant, or an unbound tenant | 404 / 403 |
| Altered fingerprint, wrong call, decision or body mismatch | Refused |
| Issuer key not enabled for approvals | 403 |
| Valid approval by a different supervisor | Approved, supervisor recorded |
| Same assertion sent again | Same result, not spent twice |
| Five supervisors deciding one call at once | One decided, four refused |
| Rejection with a note, through the SDK | Rejected, note recorded as the reason, poll endpoint agrees |
| Approve after a rejection | 409 APPROVAL_ALREADY_DECIDED |
| Approval through the SDK | Approved |

Database read-back: 8 test calls, each decided call has channel `DELEGATED`, approver, issuer and JTI recorded, exactly one spent assertion and one audit entry, and no Gateway user (`decided_by` empty). Direct edits were refused by the database: changing a pending call's input ("A recorded tool call cannot be edited") and flipping a rejected call to approved ("This tool call was already decided").

All fixtures are switched off: four issuer keys and two bindings revoked, two API keys revoked, the test tool disabled. The eight recorded test calls remain as history on the development application.

## Not verified
- The admin approval path after the database change was not exercised by a signed-in admin.
- The Tools screen columns were not viewed in a signed-in browser.
- A decision signed by a revoked issuer key was not sent live (the key lookup refusal is the 13.2 path).
- Decisions on tool calls requested by a model during a delegated run (only `/v1/tools/execute` calls were decided live).

## Gaps
- No screen to register issuer keys or switch on approval signing; it is a database change by a platform admin today.
- No notification to the product when a call is waiting; the product polls `GET /v1/tools/executions/{id}`.
- Pending calls do not expire.
