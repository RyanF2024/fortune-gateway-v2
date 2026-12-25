# FORTUNE//GATEWAY TypeScript SDK

Dependency-free, ESM, server-side client for Node 20+ and fetch-compatible runtimes. Version 0.1.0 is prepared for release; npm availability must be confirmed before registry installation.

```ts
import { FortuneGateway, FortuneGatewayError, type GenerateRequest } from 'fortune-gateway-sdk';

const apiKey = process.env.FORTUNE_GATEWAY_API_KEY;
if (!apiKey) throw new Error('Set FORTUNE_GATEWAY_API_KEY');
const client = new FortuneGateway({ apiKey });
const request: GenerateRequest = {
  application: 'support', // registered application slug
  agent: 'support-agent', // optional active, governed agent slug
  input: [{ role: 'user', content: 'Summarise this support ticket.' }],
  idempotency_key: crypto.randomUUID(),
  options: { max_retries: 0 },
};
try {
  const run = await client.generate(request, { timeoutMs: 120000 });
  if (run.status !== 'completed') throw new Error(run.error?.message ?? run.status);
  console.log(run.id, run.output, run.usage, run.cost);
} catch (error) {
  if (error instanceof FortuneGatewayError) console.error(error.code, error.status, error.traceId);
  throw error;
}
```

## Install locally before publication

From the repository: `npm --prefix packages/sdk run build`, then install the package directory or the inspected tarball in your consuming application. After a confirmed npm release: `npm install fortune-gateway-sdk`.

## Contract

`new FortuneGateway({ apiKey, baseUrl?, fetch? })` defaults to the production origin and calls `/api/public/v1/ai/generate`. `baseUrl` must be an HTTPS origin (HTTP allowed for localhost). Custom fetch is supported for testing. Redirects are rejected to avoid forwarding credentials. API keys must never be embedded in browsers, logs, source control or mobile apps.

`generate(request, { signal?, timeoutMs? })` returns `GenerateResponse`; HTTP 200 with a failed/timeout/cancelled task is returned unchanged. Inspect `status` before consuming output. Exported types cover messages, native tools, cache, model selection, capabilities, extensible options and response metering. Types are not server-side validation; the server remains authoritative. Usage cost is not an invoice, a payment receipt, or proof of successful fulfilment.

No automatic client retries. Provider retries still follow server options and governance. For a deliberate retry, retain the same idempotency key and identical JSON body. Respect `Retry-After`; a 409 can indicate a running or conflicting request. Never automatically resend uncertain/reconciliation-required execution. Abort or client timeout does not prove the provider stopped or that no spend occurred.

`FortuneGatewayError` includes `status`, `code`, `traceId`, `taskId`, `retryable` and raw `retryAfter`. Transport and abort failures retain their original error. Malformed envelopes raise `INVALID_RESPONSE`. The SDK never issues permits, approves versions, bypasses policy, or runs tools on behalf of the caller. Streaming and task-read/cancel helpers are not part of this release; use their documented HTTP endpoints directly.

## Delegated requests

First-party product applications act on behalf of a tenant and must pass a single-use token signed on your server with ES256 or EdDSA: `client.generate(request, { delegationToken })`. It is sent as `X-Gateway-Delegation-Token`. The SDK does not sign tokens and never holds your private key; a retry of the same request may reuse the same token together with the same `idempotency_key`.

## Release

Run package tests, build, and `npm pack --dry-run`; inspect the package list. With an npm account authorised to publish the package name, run `npm publish --access public` from this directory. Use secure npm authentication; never commit tokens. Publish requires a confirmed package name and ownership; check `npm view fortune-gateway-sdk version` afterward. No license grant is assumed; the project owner must choose a license before public distribution if desired.

## Supervisor approval of a pending tool call

A tool call that returns `pending_approval` can be decided by a supervisor in your product, without a Gateway admin account:

```ts
const call = await client.decideApproval(toolExecutionId, { decision: 'approve' }, { delegationToken: assertion });
```

`assertion` is a single-use token signed on your server by an issuer key that has approval signing enabled. Besides the usual claims it carries `purpose: "tool_approval"`, `approval_id` (the tool call id), `decision` and `action_hash` (returned with the tool call). `sub` is the supervisor and must differ from the person who requested the call. `request_hash` covers this request's body.
