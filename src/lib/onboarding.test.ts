import { beforeEach, describe, expect, it, vi } from "vitest";
import { fitChangeToLimit, runOnboarding, type OnboardChange } from "./onboarding";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getUser: mocks.getUser }, from: mocks.from, rpc: mocks.rpc } }));

const base: OnboardChange = { agentIndex: 0, changeClass: "PROMPT", riskClass: "LOW", mode: "CANARY", traffic: 20, justification: "x", newInstructions: "y" };

describe("first change must fit the agent's limits", () => {
  it("refuses traffic above the agent's maximum", () => {
    expect(fitChangeToLimit({ ...base, traffic: 30 }, { maxTraffic: 25, modes: ["CANARY"], permitsPerDay: 5 })).toMatch(/25%/);
  });
  it("refuses a go-live mode the agent doesn't allow", () => {
    expect(fitChangeToLimit({ ...base, mode: "FULL" }, { maxTraffic: 100, modes: ["SHADOW", "CANARY"], permitsPerDay: 5 })).toMatch(/full/);
  });
  it("accepts a change at exactly the limit", () => {
    expect(fitChangeToLimit({ ...base, traffic: 25 }, { maxTraffic: 25, modes: ["CANARY"], permitsPerDay: 5 })).toBeNull();
  });
});

describe("authenticated workspace setup", () => {
  beforeEach(() => vi.resetAllMocks());
  const agents = [{ name: "Support", purpose: "Draft replies", instructions: "Draft safe support replies." }];
  const limits = [{ maxTraffic: 25, modes: ["CANARY"], permitsPerDay: 5 }];

  it("refuses signed-out creation before any writes", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    await expect(runOnboarding("Partner", agents, limits, base)).rejects.toThrow("Sign in");
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("binds the workspace and request to the signed-in owner without an admin check", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "partner-user" } }, error: null });
    const inserts: Record<string, unknown> = {};
    mocks.from.mockImplementation((table: string) => ({ insert: (row: unknown) => {
      inserts[table] = row;
      return { select: () => ({ single: async () => ({ data: { id: table + "-id" }, error: null }) }) };
    } }));
    mocks.rpc.mockResolvedValue({ data: "version-id", error: null });
    await expect(runOnboarding(" Partner ", agents, limits, base)).resolves.toEqual({ orgId: "organisations-id", requestId: "accept_requests-id" });
    expect(inserts['organisations']).toEqual({ name: "Partner", user_id: "partner-user" });
    expect(inserts['accept_requests']).toMatchObject({ organization_id: "organisations-id", requested_by: "partner-user" });
  });

  it("rejects missing limits before creating a partial workspace", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "partner-user" } }, error: null });
    await expect(runOnboarding("Partner", agents, [], base)).rejects.toThrow("Each agent needs limits");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
