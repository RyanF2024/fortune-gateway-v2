// Build 13.1: loads the recorded rows for the pure tenant-binding decision. Not yet called by the request
// pipeline; Build 13.2 invokes it only after a delegation token has been verified.
import type { Db } from "./common.server";
import { decideTenantBinding, parseTenantRef, type BindingDecision } from "./tenant-binding";

export async function resolveTenantBinding(db: Db, applicationId: string, tenantRef: unknown): Promise<BindingDecision> {
  const ref = parseTenantRef(tenantRef);
  const { data: application, error: appErr } = await db.from("applications")
    .select("id, organization_id, first_party_product_id").eq("id", applicationId).maybeSingle();
  if (appErr) throw new Error("Could not read the application");
  if (!application) return { ok: false, status: 403, code: "TENANT_BINDING_NOT_SUPPORTED", message: "This application is not registered to a first-party product." };
  let product = null;
  if (application.first_party_product_id) {
    const { data, error } = await db.from("first_party_products")
      .select("id, organization_id, product_key, status").eq("id", application.first_party_product_id).maybeSingle();
    if (error) throw new Error("Could not read the product");
    product = data;
  }
  let binding = null;
  if (ref) {
    const { data, error } = await db.from("application_tenant_bindings")
      .select("id, organization_id, application_id, tenant_ref, status")
      .eq("application_id", application.id).eq("tenant_ref", ref).maybeSingle();
    if (error) throw new Error("Could not read the tenant binding");
    binding = data;
  }
  return decideTenantBinding({ tenantRef, application, product, binding });
}
