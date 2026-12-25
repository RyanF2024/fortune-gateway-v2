# Changelog

## 0.1.0 (unpublished)
- Typed generation requests and canonical responses.
- Fetch-based server-only client with explicit cancellation/timeout.
- Structured API errors; no automatic retries or governance mutations.
- `generate(request, { delegationToken })` sends `X-Gateway-Delegation-Token` for first-party product applications.
- `decideApproval(id, { decision, note? }, { delegationToken })` records a tenant supervisor's signed decision on a pending tool call; `ToolExecution` type added.
