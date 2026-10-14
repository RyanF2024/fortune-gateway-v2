import { describe, expect, it } from "vitest";
import { dispatchExecutionTarget, evaluateExecutionStrategy, TargetDispatchProhibitedError } from "./evaluate";
import { isExecutionFabricShadowEnabled, loadCandidateTargets, observeShadowStrategy } from "./shadow.server";
import type { CandidateTarget } from "./types";

const target = (o: Partial<CandidateTarget>): CandidateTarget => ({
  id: "t", slug: "t", kind: "MANAGED", status: "ACTIVE", modelId: "m", modelActive: true,
  runtimeId: null, computeNodeId: null, providerConnected: true, nodeStatus: null,
  runtimeOnNode: null, modelOnRuntime: null, evidence: [], contextWindow: {},
  privacyClasses: [], residencyRegions: [], sovereigntyClass: null,
  estimatedLatencyMs: 100, inputCostPer1M: 1, ...o,
});

describe("Build 02: no-dispatch", () => {
  it("dispatching a target always throws", () => {
    const d = evaluateExecutionStrategy({ requiredCapabilities: [], candidates: [target({})] });
    expect(d.dispatchable).toBe(false);
    expect(d.mode).toBe("SHADOW");
    expect(() => dispatchExecutionTarget(d, "t")).toThrow(TargetDispatchProhibitedError);
  });
});

describe("Build 02: ranking order", () => {
  const cands = [
    target({ id: "c", slug: "expensive", inputCostPer1M: 5 }),
    target({ id: "a", slug: "cheap-slow", inputCostPer1M: 1, estimatedLatencyMs: 900 }),
    target({ id: "b", slug: "cheap-fast", inputCostPer1M: 1, estimatedLatencyMs: 50 }),
    target({ id: "d", slug: "degraded-cheapest", kind: "NODE", nodeStatus: "DEGRADED", runtimeId: "r", computeNodeId: "n", runtimeOnNode: true, modelOnRuntime: true, providerConnected: null, inputCostPer1M: 0 }),
    target({ id: "e", slug: "offline", kind: "NODE", nodeStatus: "OFFLINE", runtimeOnNode: true, modelOnRuntime: true, inputCostPer1M: 0 }),
  ];
  it("ready before degraded, then cost, then latency; failing targets never ranked", () => {
    const d = evaluateExecutionStrategy({ requiredCapabilities: [], candidates: cands });
    expect(d.selectedTargetId).toBe("b");
    expect(d.fallbackTargetIds).toEqual(["a", "c", "d"]);
    expect(d.candidates.find((c) => c.targetId === "e")?.rank).toBeNull();
  });
  it("same result regardless of input order", () => {
    const a = evaluateExecutionStrategy({ requiredCapabilities: [], candidates: cands });
    const b = evaluateExecutionStrategy({ requiredCapabilities: [], candidates: [...cands].reverse() });
    expect(b.selectedTargetId).toBe(a.selectedTargetId);
    expect(b.fallbackTargetIds).toEqual(a.fallbackTargetIds);
  });
});

describe("Build 02: workspace isolation", () => {
  it("every org-owned table read is filtered to the caller's organisation", async () => {
    const filters: Record<string, [string, unknown][]> = {};
    const db = {
      from(table: string) {
        const q: any = {
          select: () => q, in: () => q,
          eq: (col: string, v: unknown) => { (filters[table] ??= []).push([col, v]); return q; },
          then: (res: any) => res({ data: table === "execution_targets" ? [{ id: "t", model_id: "m", provider_id: "p", compute_node_id: "n", runtime_id: "r", target_kind: "NODE" }] : [] }),
        };
        return q;
      },
    };
    await loadCandidateTargets(db, "org-A");
    expect(filters["execution_targets"]).toContainEqual(["organization_id", "org-A"]);
    expect(filters["models"]).toContainEqual(["organization_id", "org-A"]);
    expect(filters["providers"]).toContainEqual(["organisation_id", "org-A"]);
    expect(filters["compute_nodes"]).toContainEqual(["organization_id", "org-A"]);
  });
});

describe("Build 02: test mode off by default", () => {
  it("off when unset or not exactly 'true'", () => {
    expect(isExecutionFabricShadowEnabled({})).toBe(false);
    expect(isExecutionFabricShadowEnabled({ EXECUTION_FABRIC_SHADOW: "1" })).toBe(false);
    expect(isExecutionFabricShadowEnabled({ EXECUTION_FABRIC_SHADOW: "true" })).toBe(true);
  });
  it("records nothing and touches no table when off", async () => {
    let touched = false;
    const db = { from: () => { touched = true; throw new Error("should not be called"); } };
    const r = await observeShadowStrategy(db, { org: "o", taskId: "t", traceId: "x", routingDecisionId: null, requiredCapabilities: [], liveModelId: "m", liveProviderId: null }, {});
    expect(r).toBeNull();
    expect(touched).toBe(false);
  });
});
