# Build 13.1 — First-party product registry and tenant bindings

Migration: `drizzle/migrations/0088_first_party_products_and_tenant_bindings.sql` (additive).

## What exists now
- `first_party_products`: generic registry (product_key, name, status ACTIVE/SUSPENDED/RETIRED) owned by the INTERNAL organisation. Read = org member or platform admin; write = platform admin. Product identity is immutable. Seeded: `demand-radar`, `collect-os`.
- `applications.first_party_product_id` (nullable): set or changed by platform admins only, same-organisation product, and frozen once the application has tenant bindings.
- `application_tenant_bindings`: `(application_id, tenant_ref)` unique; `id` is the authoritative surrogate (`tenant_binding_id`) for later idempotency and attribution. Read = org member; insert/update = org ADMIN+; no client delete. Guard: application must be in the same organisation and linked to a product, identity columns immutable, starts ACTIVE, ACTIVE <-> SUSPENDED, REVOKED is terminal and stamped. Audited through `audit_row('tenant_binding')`.
- `src/lib/runtime/tenant-binding.ts`: pure fail-closed decision (`decideTenantBinding`) with error codes TENANT_REF_INVALID, TENANT_BINDING_NOT_SUPPORTED, PRODUCT_INACTIVE, TENANT_BINDING_NOT_FOUND, TENANT_BINDING_SUSPENDED, TENANT_BINDING_REVOKED. `tenant-binding.server.ts` loads the rows for it.
- Two DEVELOPMENT applications registered under the internal organisation: `demand-radar`, `collect-os`.

## Unchanged
- `/v1/ai/generate`, `/v1/ai/stream`, API-key verification, idempotency and economics. The binding resolver is not called by the request pipeline until Build 13.2 verifies a delegation token.

## Evidence
- `src/lib/runtime/tenant-binding.test.ts`: 9 tests.
- Live database guard checks (2026-12-23, service path, test row removed afterwards): binding on a non-product application refused; cross-organisation binding refused; malformed reference refused; duplicate reference refused; tenant reference edit refused; product change with bindings refused; product key rename refused; revoke stamped; re-activation after revoke refused.

## Not verified
- Row-level access as a signed-in non-admin member was not exercised live (no partner session available); the policies were applied but only the guards were tested.

## Deferred
- 13.2: `delegation_issuers`, token verifier, JTI consumption, tenant-scoped idempotency. No management screen for products or bindings yet.
