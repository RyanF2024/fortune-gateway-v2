// Build 13.2: delegated execution gate shared by /generate and /stream through runRequest().
// Order: token signature and claims first, then the recorded tenant binding. The tenant reference in the
// token is a lookup hint; the binding row id is the only tenant authority carried downstream.
import type { Db } from "./common.server";
import { DELEGATION_HEADER, canonicalRequestHash, verifyDelegationToken, type DelegationFailure, type DelegationPurpose, type VerifiedDelegation } from "./delegation-token";
import { resolveTenantBinding } from "./tenant-binding.server";

export type DelegationContext = VerifiedDelegation & { tenantBindingId: string; approvalEnabled?: boolean; claims?: Record<string, unknown> };
type Refusal = { ok: false; status: number; code: string; message: string };

export async function resolveDelegation(
  db: Db, request: Request,
  app: { id: string; first_party_product_id: string | null },
  body: unknown,
  purpose: DelegationPurpose = "execution",
): Promise<{ ok: true; delegation: DelegationContext | null } | Refusal | DelegationFailure> {
  const token = request.headers.get(DELEGATION_HEADER);
  if (!token) {
    // A first-party product application never runs unattributed: fail closed without a token.
    if (app.first_party_product_id) return { ok: false, status: 401, code: "DELEGATION_TOKEN_REQUIRED", message: "This application runs on behalf of tenants; send X-Gateway-Delegation-Token." };
    return { ok: true, delegation: null };
  }
  if (!app.first_party_product_id) return { ok: false, status: 403, code: "TENANT_BINDING_NOT_SUPPORTED", message: "This application is not registered to a first-party product, so it cannot accept a delegation token." };

  let approvalEnabled = false;
  const verified = await verifyDelegationToken(token, {
    now: Date.now(), purpose,
    requestHash: await canonicalRequestHash(body),
    resolveKey: async (issuer, keyId) => {
      const { data, error } = await db.from("delegation_issuers").select("id, algorithm, public_key_jwk, status, approval_enabled")
        .eq("application_id", app.id).eq("issuer", issuer).eq("key_id", keyId).maybeSingle();
      if (error) throw new Error("Could not read the delegation issuer");
      approvalEnabled = data?.approval_enabled === true;
      return data;
    },
  });
  if (!verified.ok) return verified;

  const binding = await resolveTenantBinding(db, app.id, verified.value.tenantRef);
  if (!binding.ok) return binding;
  if (binding.productKey !== verified.value.productKey)
    return { ok: false, status: 403, code: "DELEGATION_PRODUCT_MISMATCH", message: "The delegation token names a different product than this application." };
  return { ok: true, delegation: { ...verified.value, tenantBindingId: binding.tenantBindingId, ...(purpose === "tool_approval" ? { approvalEnabled, claims: verified.claims ?? {} } : {}) } };
}
