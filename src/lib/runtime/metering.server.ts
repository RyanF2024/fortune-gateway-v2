// Usage metering and deterministic alert evaluation. Never allowed to fail a request.
import type { Db } from "./common.server";

export async function recordUsage(db: Db, org: string, entries: { meter: string; qty: number; idem: string; costUsd?: number }[]) {
  for (const e of entries) {
    if (!(e.qty > 0)) continue;
    const { error } = await db.rpc("record_usage", { _org: org, _meter: e.meter, _qty: e.qty, _idem: e.idem, _provider_cost_usd: e.costUsd ?? 0 });
    if (error) console.error("[runtime] record_usage failed", e.meter, error);
  }
}

export async function evaluateAlerts(db: Db, org: string) {
  const { error } = await db.rpc("evaluate_runtime_alerts", { _org: org });
  if (error) console.error("[runtime] evaluate_runtime_alerts failed", error);
  const b = await db.rpc("evaluate_budget_alerts", { _org: org });
  if (b.error) console.error("[runtime] evaluate_budget_alerts failed", b.error);
}

/** Post-run bookkeeping: meters + alerts. Swallows errors so telemetry never breaks the response. */
export async function afterRun(db: Db, org: string, taskId: string, u: { rolloutAgent?: string | undefined; tokens: number; costUsd: number; cacheHit?: boolean; byok?: boolean }) {
  try {
    await recordUsage(db, org, [
      { meter: "gateway_requests", qty: 1, idem: `req:${taskId}`, costUsd: u.costUsd },
      { meter: "tokens", qty: u.tokens, idem: `tok:${taskId}` },
      ...(u.cacheHit ? [{ meter: "cache_hits", qty: 1, idem: `cache:${taskId}` }] : []),
    ]);
    if (u.costUsd > 0) {
      const { error } = await db.rpc("accrue_invoice", { _org: org, _cost_usd: u.costUsd, _byok: !!u.byok });
      if (error) console.error("[runtime] accrue_invoice failed", error);
    }
    await evaluateAlerts(db, org);
    if (u.rolloutAgent) {
      const { error } = await db.rpc("evaluate_rollout", { _agent: u.rolloutAgent });
      if (error) console.error("[runtime] evaluate_rollout failed", error);
    }
  } catch (e) {
    console.error("[runtime] afterRun failed", taskId, e);
  }
}
