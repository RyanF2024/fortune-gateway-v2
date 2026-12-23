// Build 13.1: pure, fail-closed tenant-binding decision. A caller-supplied tenant reference is only a lookup
// hint; authority comes from the recorded binding row, whose id is the surrogate used downstream.

export const TENANT_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/** Returns the reference unchanged when well formed (opaque and case-sensitive), otherwise null. */
export function parseTenantRef(value: unknown): string | null {
  return typeof value === "string" && TENANT_REF_PATTERN.test(value) ? value : null;
}

export type BindingApplication = { id: string; organization_id: string; first_party_product_id: string | null };
export type BindingProduct = { id: string; organization_id: string; product_key: string; status: string };
export type BindingRow = { id: string; organization_id: string; application_id: string; tenant_ref: string; status: string };

export type BindingDecision =
  | { ok: true; tenantBindingId: string; productKey: string }
  | { ok: false; status: 400 | 403; code: BindingErrorCode; message: string };

export type BindingErrorCode =
  | "TENANT_REF_INVALID"
  | "TENANT_BINDING_NOT_SUPPORTED"
  | "PRODUCT_INACTIVE"
  | "TENANT_BINDING_NOT_FOUND"
  | "TENANT_BINDING_SUSPENDED"
  | "TENANT_BINDING_REVOKED";

const deny = (status: 400 | 403, code: BindingErrorCode, message: string): BindingDecision => ({ ok: false, status, code, message });

export function decideTenantBinding(input: {
  tenantRef: unknown;
  application: BindingApplication;
  product: BindingProduct | null;
  binding: BindingRow | null;
}): BindingDecision {
  const ref = parseTenantRef(input.tenantRef);
  if (!ref) return deny(400, "TENANT_REF_INVALID", "The tenant reference is missing or malformed.");
  const { application: app, product, binding } = input;
  if (!app.first_party_product_id || !product || product.id !== app.first_party_product_id || product.organization_id !== app.organization_id) {
    return deny(403, "TENANT_BINDING_NOT_SUPPORTED", "This application is not registered to a first-party product.");
  }
  if (product.status !== "ACTIVE") return deny(403, "PRODUCT_INACTIVE", "The product is not active.");
  // A row for another organisation, application or reference is treated exactly like no row.
  if (!binding || binding.organization_id !== app.organization_id || binding.application_id !== app.id || binding.tenant_ref !== ref) {
    return deny(403, "TENANT_BINDING_NOT_FOUND", "No tenant binding exists for this application and tenant reference.");
  }
  if (binding.status === "REVOKED") return deny(403, "TENANT_BINDING_REVOKED", "The tenant binding has been revoked.");
  if (binding.status === "SUSPENDED") return deny(403, "TENANT_BINDING_SUSPENDED", "The tenant binding is suspended.");
  if (binding.status !== "ACTIVE") return deny(403, "TENANT_BINDING_NOT_FOUND", "No active tenant binding exists for this tenant reference.");
  return { ok: true, tenantBindingId: binding.id, productKey: product.product_key };
}
