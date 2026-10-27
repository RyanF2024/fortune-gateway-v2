/**
 * Build 11 deterministic replay recommendation. Advisory only: it never authorises
 * promotion, and missing fulfilment or cost evidence is never treated as a pass.
 */
export type ReplayRun = { id: string; source_task_id: string; arm: "BASELINE" | "CANDIDATE" | string; status: string; latency_ms: number | null; cost_usd: number };
export type ReplayClaim = { source_task_id: string; arm: string; status: "CLAIMED" | "SETTLED" | "UNKNOWN_COST" | string; settled_cost_usd: number | null };
export type ReplayOutcome = { replay_run_id: string; definition_key: string; status: string; conclusion: "PASS" | "FAIL" | null };
export type Dimension = { state: "MEASURED" | "UNKNOWN"; baseline: number | null; candidate: number | null; note: string };
export type Recommendation = {
  verdict: "INSUFFICIENT_EVIDENCE" | "KEEP_BASELINE" | "WORTH_REVIEW";
  authorises: false;
  dimensions: { fulfilment: Dimension; reliability: Dimension; latency: Dimension; cost: Dimension };
  limitations: string[];
};

/** Hard cap sent to the provider on every replay send (reasoning included); the reservation prices exactly this. */
export const REPLAY_MAX_OUTPUT_TOKENS = 8000;
/** A send cut off by the cap is an incomplete answer: it never counts as technical or task success. */
export const replayTruncated = (finishReason: string | null | undefined) => !!finishReason && finishReason !== "stop" && finishReason !== "completed";
/** Worst-case reservation before a send, priced at the hard output cap. */
export function replayWorstCaseUsd(msgs: { content?: unknown }[], price: { input_cost_per_unit: number; output_cost_per_unit: number }) {
  const chars = msgs.reduce((a, m) => a + (typeof m.content === "string" ? m.content.length : 0), 0);
  const inTok = Math.ceil(chars / 3) + 100;
  return Math.max(0.000001, (inTok * Number(price.input_cost_per_unit) + REPLAY_MAX_OUTPUT_TOKENS * Number(price.output_cost_per_unit)) / 1e6);
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function recommendReplay(input: { experimentStatus: string; sourceTaskIds: string[]; runs: ReplayRun[]; claims: ReplayClaim[]; outcomes: ReplayOutcome[] }): Recommendation {
  const limitations: string[] = [];
  const ids = [...new Set(input.sourceTaskIds)];
  const pick = (arm: string) => ids.map((id) => input.runs.filter((r) => r.source_task_id === id && r.arm === arm)).map((x): ReplayRun | null => (x.length === 1 ? x[0]! : null));
  const b = pick("BASELINE"), c = pick("CANDIDATE");
  const paired = ids.length > 0 && b.every(Boolean) && c.every(Boolean);
  const complete = input.experimentStatus === "COMPLETED" && paired;
  if (!complete) limitations.push("The replay has not finished with every input run on both sides.");

  const outcome = (run: ReplayRun | null, key: string): ReplayOutcome | undefined => {
    const rows = input.outcomes.filter((o) => o.replay_run_id === run?.id && o.definition_key === key);
    const done = rows.find((o) => o.status === "COMPLETED");
    // A send with no usable answer cannot have fulfilled the task; it needs no human review.
    if (!done && key === "fulfilment" && outcome(run, "technical")?.conclusion === "FAIL") return { replay_run_id: run!.id, definition_key: key, status: "COMPLETED", conclusion: "FAIL" };
    return done ?? rows[0];
  };
  const rate = (runs: (ReplayRun | null)[], key: string) => {
    const os = runs.map((r) => outcome(r, key));
    if (!runs.length || os.some((o) => !o || o.status !== "COMPLETED")) return null;
    return (os.filter((o) => o!.conclusion === "PASS").length / os.length) * 100;
  };
  const fb = complete ? rate(b, "fulfilment") : null, fc = complete ? rate(c, "fulfilment") : null;
  const rb = complete ? rate(b, "technical") : null, rc = complete ? rate(c, "technical") : null;
  if (fb === null || fc === null) limitations.push("Task fulfilment has not been evaluated for every replayed answer; technical success is not outcome success.");

  const lat = (runs: (ReplayRun | null)[]) => (runs.every((r) => r?.status === "COMPLETED" && r.latency_ms !== null) ? mean(runs.map((r) => r!.latency_ms!)) : null);
  const lb = complete ? lat(b) : null, lc = complete ? lat(c) : null;

  const unknownCost = input.claims.some((x) => x.status !== "SETTLED");
  if (unknownCost) limitations.push("Some replay sends have unconfirmed cost; their reserved amount stays counted and no savings figure is shown.");
  const cost = (arm: string) => (!complete || unknownCost ? null : mean(input.claims.filter((x) => x.arm === arm).map((x) => Number(x.settled_cost_usd))));
  const cb = cost("BASELINE"), cc = cost("CANDIDATE");
  limitations.push("Replay cost is the configured rate on a small sample, not an invoice or verified production saving.");

  const dim = (bv: number | null, cv: number | null, note: string): Dimension => ({ state: bv === null || cv === null ? "UNKNOWN" : "MEASURED", baseline: bv, candidate: cv, note });
  const dimensions = {
    fulfilment: dim(fb, fc, "Share of answers that met the task, per recorded evaluation."),
    reliability: dim(rb, rc, "Share of sends that technically completed with a non-empty answer."),
    latency: dim(lb, lc, "Average response time of completed sends."),
    cost: dim(cb, cc, "Average confirmed replay cost per send."),
  };
  let verdict: Recommendation["verdict"] = "INSUFFICIENT_EVIDENCE";
  if (complete && fb !== null && fc !== null && rb !== null && rc !== null && !unknownCost) verdict = fc < fb || rc < rb ? "KEEP_BASELINE" : "WORTH_REVIEW";
  return { verdict, authorises: false, dimensions, limitations };
}
