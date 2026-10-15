// BUILD 02 release gate (checklist F01–F15) — shadow mode must never execute anything.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dispatchExecutionTarget, evaluateExecutionStrategy, TargetDispatchProhibitedError } from "./evaluate";
import { observeShadowStrategy } from "./shadow.server";
import type { CandidateTarget } from "./types";

const ready: CandidateTarget = {
  id: "t1", slug: "ready", kind: "MANAGED", status: "ACTIVE", modelId: "m", modelActive: true,
  runtimeId: null, computeNodeId: null, providerConnected: true, nodeStatus: null, runtimeOnNode: null,
  modelOnRuntime: null, evidence: [{ capability: "TEXT_GENERATION", level: "VERIFIED", source: "t" }],
  contextWindow: { maxSafe: 100000 }, privacyClasses: [], residencyRegions: [], sovereigntyClass: null,
  estimatedLatencyMs: 10, inputCostPer1M: 1,
};
const params = { org: "org-A", taskId: "task", traceId: "tr", routingDecisionId: "rd", requiredCapabilities: ["text"], liveModelId: "m", liveProviderId: "p" };
const ON = { EXECUTION_FABRIC_SHADOW: "true" };

/** Fake DB recording every write; reads return one ready managed target. */
function recordingDb() {
  const writes: { table: string; op: string; row: any }[] = [];
  const db = {
    from(table: string) {
      const rows: Record<string, any[]> = {
        execution_targets: [{ id: "t1", slug: "ready", target_kind: "MANAGED", status: "ACTIVE", model_id: "m", provider_id: "p" }],
        models: [{ id: "m", status: "ACTIVE", capabilities: ["text"], input_cost_per_unit: 1 }],
        providers: [{ id: "p", status: "CONFIGURED" }],
      };
      const q: any = {
        select: () => q, eq: () => q, in: () => q, single: () => q,
        insert: (row: any) => { writes.push({ table, op: "insert", row }); return q; },
        update: (row: any) => { writes.push({ table, op: "update", row }); return q; },
        delete: () => { writes.push({ table, op: "delete", row: null }); return q; },
        then: (res: any) => res({ data: writes.at(-1)?.table === table && writes.at(-1)?.op === "insert" ? { id: "s1" } : rows[table] ?? [] }),
      };
      return q;
    },
  };
  return { db, writes };
}

describe("F13/F15: no dispatch even for a fully eligible target", () => {
  it("eligible target is selected but dispatch still throws", () => {
    const d = evaluateExecutionStrategy({ requiredCapabilities: ["text"], candidates: [ready] });
    expect(d.selectedTargetId).toBe("t1");
    expect(d.dispatchable).toBe(false);
    expect(() => dispatchExecutionTarget(d, "t1")).toThrow(TargetDispatchProhibitedError);
  });
});

describe("F05–F12: shadow observation writes only its own record", () => {
  it("only inserts a strategy and links the routing decision's V3 columns", async () => {
    const { db, writes } = recordingDb();
    const d = await observeShadowStrategy(db, params, ON);
    expect(d?.selectedTargetId).toBe("t1");
    expect(writes.map((w) => `${w.op}:${w.table}`)).toEqual(["insert:execution_strategies", "update:routing_decisions"]);
    expect(Object.keys(writes[1]!.row).sort()).toEqual(["execution_strategy_id", "execution_target_id"]);
    // Live V2 choice is recorded as live, not overwritten by the shadow choice (E07/F11).
    expect(writes[0]!.row.live_model_id).toBe("m");
  });
});

describe("F14: shadow failure never fails the live request", () => {
  it("errors are swallowed and return null", async () => {
    const db = { from: () => { throw new Error("db down"); } };
    await expect(observeShadowStrategy(db, params, ON)).resolves.toBeNull();
  });
});

describe("F03: client input cannot enable shadow mode", () => {
  it("only the server env flag counts", async () => {
    const { db, writes } = recordingDb();
    const r = await observeShadowStrategy(db, { ...params, ...({ EXECUTION_FABRIC_SHADOW: "true" } as any) }, {});
    expect(r).toBeNull();
    expect(writes).toEqual([]);
  });
});

describe("F06–F08: no model, provider, node, runtime or tool code is reachable", () => {
  it("fabric modules import nothing outside src/lib/fabric", () => {
    for (const f of ["evaluate.ts", "shadow.server.ts", "capabilities.ts", "types.ts"]) {
      const src = readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
      const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
      for (const i of imports) expect(i!.startsWith("./")).toBe(true);
      expect(src).not.toMatch(/fetch\(|Adapter|runRequest|accept_take_permit|accept_consume_permit|record_usage|ai_executions|execution_events/);
    }
  });
});
