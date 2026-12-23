// Build 13.3: pure tenant-budget arithmetic. The database decides (row lock in reserve_tenant_budget);
// this module only prices the worst case that is reserved and words the refusal.

/** Hard output cap sent to the provider on every budgeted tenant run (reasoning included); the reservation prices exactly this. */
export const TENANT_MAX_OUTPUT_TOKENS = 8000;

type Price = { input_cost_per_unit: number | string | null; output_cost_per_unit: number | string | null };

/** Conservative input-token ceiling: one token per two UTF-8 bytes of everything sent, plus fixed overhead. */
export function inputTokenCeiling(messages: unknown, tools: unknown = []): number {
  const bytes = new TextEncoder().encode(JSON.stringify([messages ?? [], tools ?? []])).length;
  return Math.ceil(bytes / 2) + 64;
}

/** Worst case for one run: the dearest model in the plan at the input ceiling and the full output cap. */
export function worstCaseReservation(plan: Price[], inputTokens: number, outputCap: number = TENANT_MAX_OUTPUT_TOKENS): { usd: number; tokens: number } {
  if (!Number.isFinite(inputTokens) || inputTokens < 0 || !Number.isInteger(outputCap) || outputCap <= 0) throw new Error("Invalid reservation inputs");
  let usd = 0;
  for (const m of plan) {
    const inRate = Number(m.input_cost_per_unit ?? 0), outRate = Number(m.output_cost_per_unit ?? 0);
    if (!Number.isFinite(inRate) || !Number.isFinite(outRate) || inRate < 0 || outRate < 0) throw new Error("Invalid model price");
    usd = Math.max(usd, (inputTokens * inRate + outputCap * outRate) / 1_000_000);
  }
  return { usd: Math.ceil(usd * 1e8) / 1e8, tokens: Math.ceil(inputTokens) + outputCap };
}

export type ReserveRow = {
  outcome: string; limit_usd: number | string | null; token_limit: number | string | null;
  committed_usd: number | string | null; committed_tokens: number | string | null;
  held_usd: number | string | null; held_tokens: number | string | null;
};

export type BudgetDecision =
  | { kind: "unbudgeted" }
  | { kind: "reserved" }
  | { kind: "refused"; status: number; code: string; message: string };

/** Anything other than an explicit RESERVED or NO_BUDGET refuses the run: a missing answer is never permission. */
export function decideReservation(row: ReserveRow | null | undefined, want: { usd: number; tokens: number }): BudgetDecision {
  if (!row) return { kind: "refused", status: 503, code: "TENANT_BUDGET_UNAVAILABLE", message: "The tenant budget could not be checked; nothing was sent." };
  if (row.outcome === "NO_BUDGET") return { kind: "unbudgeted" };
  if (row.outcome === "RESERVED") return { kind: "reserved" };
  if (row.outcome === "TENANT_BUDGET_EXCEEDED") {
    const parts: string[] = [];
    if (row.limit_usd !== null) parts.push(`$${Number(row.committed_usd ?? 0).toFixed(4)} spent and $${Number(row.held_usd ?? 0).toFixed(4)} held of $${Number(row.limit_usd).toFixed(Number(row.limit_usd) < 0.01 ? 4 : 2)}; this run needs up to $${want.usd.toFixed(4)}`);
    if (row.token_limit !== null) parts.push(`${Number(row.committed_tokens ?? 0)} tokens used and ${Number(row.held_tokens ?? 0)} held of ${Number(row.token_limit)}; this run needs up to ${want.tokens}`);
    return { kind: "refused", status: 402, code: "TENANT_BUDGET_EXCEEDED", message: `This tenant's monthly budget cannot cover the run (${parts.join("; ")}). Nothing was sent.` };
  }
  return { kind: "refused", status: 503, code: "TENANT_BUDGET_UNAVAILABLE", message: "The tenant budget could not be checked; nothing was sent." };
}
