import { describe, it, expect } from "vitest";
import { decideTenantBinding, parseTenantRef, type BindingApplication, type BindingProduct, type BindingRow } from "./tenant-binding";

const ORG = "11111111-1111-4111-8111-111111111111";
const OTHER_ORG = "22222222-2222-4222-8222-222222222222";
const application: BindingApplication = { id: "app-1", organization_id: ORG, first_party_product_id: "prod-1" };
const product: BindingProduct = { id: "prod-1", organization_id: ORG, product_key: "collect-os", status: "ACTIVE" };
const binding: BindingRow = { id: "bind-1", organization_id: ORG, application_id: "app-1", tenant_ref: "acme-001", status: "ACTIVE" };
const decide = (over: Partial<Parameters<typeof decideTenantBinding>[0]> = {}) =>
  decideTenantBinding({ tenantRef: "acme-001", application, product, binding, ...over });
const code = (d: ReturnType<typeof decide>) => (d.ok ? "OK" : d.code);

describe("tenant reference format", () => {
  it("accepts opaque references and keeps their case", () => {
    expect(parseTenantRef("Acme_Corp:tenant-42.eu".replace("_", "."))).toBe("Acme.Corp:tenant-42.eu");
  });
  it("rejects empty, padded, overlong and non-string references", () => {
    for (const bad of ["", " acme", "acme 1", "-acme", "a".repeat(129), "acme/1", "acme'--", 42, null, undefined, { ref: "acme" }]) {
      expect(parseTenantRef(bad)).toBeNull();
    }
  });
});

describe("tenant binding decision", () => {
  it("returns the recorded binding id for an active binding on an active product", () => {
    expect(decide()).toEqual({ ok: true, tenantBindingId: "bind-1", productKey: "collect-os" });
  });
  it("rejects a malformed reference before looking at any row", () => {
    const d = decide({ tenantRef: "acme 001" });
    expect(d).toMatchObject({ ok: false, status: 400, code: "TENANT_REF_INVALID" });
  });
  it("refuses applications that are not registered to a first-party product", () => {
    expect(code(decide({ application: { ...application, first_party_product_id: null } }))).toBe("TENANT_BINDING_NOT_SUPPORTED");
    expect(code(decide({ product: null }))).toBe("TENANT_BINDING_NOT_SUPPORTED");
    expect(code(decide({ product: { ...product, id: "prod-2" } }))).toBe("TENANT_BINDING_NOT_SUPPORTED");
    expect(code(decide({ product: { ...product, organization_id: OTHER_ORG } }))).toBe("TENANT_BINDING_NOT_SUPPORTED");
  });
  it("refuses suspended and retired products", () => {
    expect(code(decide({ product: { ...product, status: "SUSPENDED" } }))).toBe("PRODUCT_INACTIVE");
    expect(code(decide({ product: { ...product, status: "RETIRED" } }))).toBe("PRODUCT_INACTIVE");
  });
  it("treats a missing binding as not found", () => {
    expect(decide({ binding: null })).toMatchObject({ ok: false, status: 403, code: "TENANT_BINDING_NOT_FOUND" });
  });
  it("never accepts a binding from another organisation, application or tenant", () => {
    expect(code(decide({ binding: { ...binding, organization_id: OTHER_ORG } }))).toBe("TENANT_BINDING_NOT_FOUND");
    expect(code(decide({ binding: { ...binding, application_id: "app-2" } }))).toBe("TENANT_BINDING_NOT_FOUND");
    expect(code(decide({ binding: { ...binding, tenant_ref: "acme-002" } }))).toBe("TENANT_BINDING_NOT_FOUND");
    expect(code(decide({ binding: { ...binding, tenant_ref: "ACME-001" } }))).toBe("TENANT_BINDING_NOT_FOUND");
  });
  it("refuses suspended, revoked and unknown binding states", () => {
    expect(code(decide({ binding: { ...binding, status: "SUSPENDED" } }))).toBe("TENANT_BINDING_SUSPENDED");
    expect(code(decide({ binding: { ...binding, status: "REVOKED" } }))).toBe("TENANT_BINDING_REVOKED");
    expect(code(decide({ binding: { ...binding, status: "PENDING" } }))).toBe("TENANT_BINDING_NOT_FOUND");
  });
});
