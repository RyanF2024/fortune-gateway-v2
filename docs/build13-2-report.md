# Build 13.2 — Delegated execution, delegation-token verifier, single-use tokens, tenant-scoped idempotency

Migration: `drizzle/migrations/0089_delegated_execution_and_scoped_idempotency.sql` (additive).

## Contract for a first-party product backend
Send the usual `Authorization: Bearer <application key>` plus one header: `X-Gateway-Delegation-Token`.
The token is a compact signed token (JWS) signed with the product's own private key; Gateway stores only the public key.

Header: `{ "alg": "ES256" | "EdDSA", "kid": "<registered key id>" }`. `jwk`, `jku`, `x5*` and `crit` are refused.

| Claim | Rule |
| --- | --- |
| `iss` | Registered issuer name for this application |
| `aud` | Exactly `fortune-gateway` |
| `sub` | Acting user reference in the product (`actor_ref`) |
| `tenant_ref` | The product's tenant reference; must have an ACTIVE binding on this application |
| `product_key` | Must equal the application's product |
| `request_hash` | Lowercase hex SHA-256 of the canonical JSON of the whole request body (keys sorted at every depth, no whitespace) |
| `jti` | Unique per token, 16–128 chars of `A-Z a-z 0-9 . _ : -`; single use |
| `iat`, `exp` | Integers; lifetime at most 120 s; 30 s clock tolerance on the start time only |

## What exists now
- `delegation_issuers`: `(application_id, issuer, key_id)` unique, `algorithm`, `public_key_jwk`, ACTIVE/REVOKED. Read = org member; write = platform admin. Guard: application in the same organisation and linked to a product; private or symmetric key material refused; key and identity immutable (rotate by adding a new key id); REVOKED is terminal. Audited.
- `delegation_token_consumptions`: primary key `(application_id, issuer, jti)`; service role only. Expired rows older than a day are pruned 50 at a time inside the claim.
- `ai_tasks`: `tenant_binding_id`, `tenant_ref`, `actor_ref`, `delegation_issuer_id`, `delegation_jti`; a `DELEGATION_VERIFIED` trace event per delegated run.
- `idempotency_keys`: `application_id`, `tenant_binding_id`; unique on `(organization_id, application_id, COALESCE(tenant_binding_id, zero uuid), idempotency_key)`. Existing rows back-filled with their application. The in-progress state is the linked canonical task's status, not a second status column.
- `claim_delegated_request` (service role only, one transaction, per-key advisory lock): earlier record with the same hash → replay or in progress; different hash → conflict; otherwise re-check issuer and binding under row locks, spend the token, reserve the key.
- `src/lib/runtime/delegation-token.ts` (pure verifier, Web Crypto, no new dependency), `delegation.server.ts` (issuer lookup + binding), wired once into `runRequest()` so `/v1/ai/generate` and `/v1/ai/stream` behave identically.
- A product-linked application refuses any request without a token (`DELEGATION_TOKEN_REQUIRED`); an ordinary application refuses a token (`TENANT_BINDING_NOT_SUPPORTED`).
- SDK: `generate(request, { delegationToken })` sends the canonical header.

## Behaviour change for existing callers
- Idempotency keys are now per application rather than per organisation: the same key on two applications of one organisation no longer collides. Nothing else changes for requests without a token.

## Evidence
- `src/lib/runtime/delegation-token.test.ts`: 18 tests (both algorithms, forged signature, altered claims, HS256/none/RS256, algorithm taken from the key, self-nominated key, unknown/revoked key, private key material, expiry/start/lifetime, audience and claim shapes, body binding, malformed tokens, canonical hash, claim outcomes). SDK: 1 new test.
- Live check on 2026-12-23 against the running app with a temporary ES256 key, two temporary bindings and a temporary development key on `collect-os` (all revoked afterwards):

| Case | Result |
| --- | --- |
| No token (generate and stream) | 401 DELEGATION_TOKEN_REQUIRED |
| Signed by another key | 401 DELEGATION_SIGNATURE_INVALID |
| Tenant without a binding | 403 TENANT_BINDING_NOT_FOUND |
| Token naming another product | 403 DELEGATION_PRODUCT_MISMATCH |
| Token issued for another body | 403 DELEGATION_REQUEST_MISMATCH |
| 600 s lifetime | 401 DELEGATION_TOKEN_LIFETIME_EXCEEDED |
| Valid token, tenant A, key K | 200 completed |
| Retry with the same token and body | 200, same run, `idempotent_replay`, token not spent again |
| New token, tenant A, key K, other body | 409 IDEMPOTENCY_CONFLICT |
| New token, tenant B, key K, other body | 200 (separate tenant scope) |
| 5 simultaneous requests, one token, no key | 1 × 200, 4 × DELEGATION_TOKEN_REPLAYED |
| 3 simultaneous requests, one token, one key | 1 × 200, 2 × IDEMPOTENCY_IN_PROGRESS, one run |
| Valid token on stream | 200, task.completed |
| Suspended binding | 403 TENANT_BINDING_SUSPENDED |
| Revoked issuer | 401 DELEGATION_ISSUER_REVOKED |

Database read-back: 5 completed runs carry binding, tenant reference, actor and token id; 5 tokens consumed; 3 scoped idempotency rows; no idempotency row without an application.

## Not verified
- A request without a token on an ordinary application (the unchanged path) was not re-run live after the idempotency change; no key for the Workspace application was available. Its code path differs only by the added application scope.
- Issuer row access as a signed-in non-admin member.
- EdDSA was verified in tests only, not against the live endpoint.

## Known limits, deferred
- A refused request that reached the claim step (replayed token, key in progress) leaves a CANCELLED run with no spend; it is bounded by the per-key rate limit.
- A token is spent only when a run is claimed; a request refused earlier (bad model, unknown agent) can be retried with the same token until it expires.
- Tool authorisation, task status/cancel and economics endpoints do not read the delegation token yet.
- No screen for issuers or bindings. No JWKS URL fetch (keys are registered rows).
- 13.3: tenant economics and budget reservations.
