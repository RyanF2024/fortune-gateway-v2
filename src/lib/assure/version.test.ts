import { beforeEach, describe, expect, it, vi } from "vitest";
const admin = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: admin }));
import { checkAgentVersion } from "./version.server";

const version = { id: "version", organization_id: "org", agent_id: "agent", parent_version_id: null, system_prompt: "Reply OK", model_identifier: "model", reasoning_effort: "low", cache_enabled: false, tool_slugs: [] };
function query(data: unknown, error: unknown = null) {
  const q: any = { data, error };
  for (const method of ["select", "eq", "insert"]) q[method] = vi.fn(() => q);
  for (const method of ["maybeSingle", "single"]) q[method] = vi.fn(async () => ({ data, error }));
  return q;
}
const caller = (allowed: boolean, error: unknown = null) => ({ from: vi.fn(() => query(version)), rpc: vi.fn(async () => ({ data: allowed, error })) });

describe("shared governed version ASSURE", () => {
  beforeEach(() => admin.from.mockReset());
  it("refuses members without DEVELOPER rights before privileged reads", async () => {
    await expect(checkAgentVersion(caller(false), "user", version.id)).rejects.toThrow("developer rights");
    expect(admin.from).not.toHaveBeenCalled();
  });
  it("refuses role-check errors even if data claims access", async () => {
    await expect(checkAgentVersion(caller(true, { message: "unavailable" }), "user", version.id)).rejects.toThrow("developer rights");
    expect(admin.from).not.toHaveBeenCalled();
  });
  it("refuses cross-tenant or cross-agent run bindings", async () => {
    await expect(checkAgentVersion(caller(true), "user", version.id, { organizationId: "other", agentId: "agent" })).rejects.toThrow("VERSION_SCOPE_MISMATCH");
    await expect(checkAgentVersion(caller(true), "user", version.id, { organizationId: "org", agentId: "other" })).rejects.toThrow("VERSION_SCOPE_MISMATCH");
    expect(admin.from).not.toHaveBeenCalled();
  });
  it("does not record a pass when policy evidence fails to load", async () => {
    admin.from.mockImplementation((table) => table === "agents" ? query({ active_version_id: null }) : table === "assure_policies" ? query(null, { message: "failed" }) : query(null));
    await expect(checkAgentVersion(caller(true), "user", version.id)).rejects.toThrow("ASSURE_EVIDENCE_UNAVAILABLE");
    expect(admin.from.mock.calls.some(([name]) => name === "assure_decisions")).toBe(false);
  });
  it("appends a canonical automated A1 decision without activating or rating anything", async () => {
    const insert = query({ id: "decision" });
    admin.from.mockImplementation((table) => table === "agents" ? query({ active_version_id: null }) : table === "assure_policies" ? query([]) : table === "assure_decisions" ? insert : query(null));
    expect(await checkAgentVersion(caller(true), "user", version.id)).toEqual({ id: "decision", verdict: "MANUAL_REVIEW" });
    expect(insert.insert).toHaveBeenCalledWith(expect.objectContaining({ organization_id: "org", agent_id: "agent", version_id: "version", kind: "AUTOMATED", assurance_level: "A1", decided_by: "user" }));
    expect(admin.from.mock.calls.map(([name]) => name)).not.toContain("outcome_evaluations");
    expect(admin.from.mock.calls.map(([name]) => name)).not.toContain("accept_permits");
  });
});