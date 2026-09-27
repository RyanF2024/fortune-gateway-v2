// Deterministic evaluation of a replay test against an agent's acceptance policy.
// Rule checks only — no AI grader. The candidate's author never decides the verdict.
import { agreement } from "./screen";

export type Policy = {
  min_runs: number; max_extra_failures: number; min_agreement: number;
  max_cost_increase_pct: number; max_latency_increase_pct: number; max_length_change_pct: number;
  require_json_if_baseline_json: boolean; require_improvement: boolean; require_human_approval: boolean;
};
export const DEFAULT_POLICY: Policy = {
  min_runs: 3, max_extra_failures: 0, min_agreement: 0.35, max_cost_increase_pct: 10, max_latency_increase_pct: 25,
  max_length_change_pct: 60, require_json_if_baseline_json: true, require_improvement: true, require_human_approval: true,
};
export type RunRow = { source_task_id: string; arm: string; status: string; output: string | null; output_tokens: number; cost_usd: number | string; latency_ms: number | null };
export type Gate = { gate: string; kind: "HARD" | "SOFT"; pass: boolean; detail: string };
export type Verdict = "ACCEPT" | "REJECT" | "INCONCLUSIVE";

const isJson = (s: string) => { try { const v = JSON.parse(s.trim()); return typeof v === "object" && v !== null; } catch { return false; } };
const pct = (a: number, b: number) => (a ? ((b - a) / a) * 100 : 0);

export function evaluateReplay(runs: RunRow[], policy: Policy) {
  const ids = [...new Set(runs.map((r) => r.source_task_id))];
  const pairs = ids.map((id) => ({ b: runs.find((r) => r.source_task_id === id && r.arm === "BASELINE"), c: runs.find((r) => r.source_task_id === id && r.arm === "CANDIDATE") }))
    .filter((p) => p.b && p.c) as { b: RunRow; c: RunRow }[];
  const ok = (r: RunRow) => r.status === "COMPLETED";
  const arm = (k: "b" | "c") => {
    const rs = pairs.map((p) => p[k]); const good = rs.filter(ok);
    return {
      runs: rs.length, failures: rs.length - good.length,
      cost: rs.reduce((s, r) => s + Number(r.cost_usd), 0) / Math.max(1, rs.length),
      latency: good.reduce((s, r) => s + (r.latency_ms ?? 0), 0) / Math.max(1, good.length),
      length: good.reduce((s, r) => s + r.output_tokens, 0) / Math.max(1, good.length),
    };
  };
  const B = arm("b"), C = arm("c");
  const both = pairs.filter((p) => ok(p.b) && ok(p.c) && p.b.output && p.c.output);
  const agr = both.length ? both.reduce((s, p) => s + agreement(p.b.output!, p.c.output!), 0) / both.length : 0;
  const jsonBase = both.filter((p) => isJson(p.b.output!));
  const jsonKept = jsonBase.filter((p) => isJson(p.c.output!)).length;
  const empty = pairs.filter((p) => ok(p.c) && !(p.c.output ?? "").trim()).length;
  const dCost = pct(B.cost, C.cost), dLat = pct(B.latency, C.latency), dLen = pct(B.length, C.length);

  const gates: Gate[] = [
    { gate: "enough evidence", kind: "HARD", pass: pairs.length >= policy.min_runs, detail: `${pairs.length} paired runs, policy needs ${policy.min_runs}` },
    { gate: "no extra failures", kind: "HARD", pass: C.failures - B.failures <= policy.max_extra_failures, detail: `${B.failures} → ${C.failures} failures (allowed +${policy.max_extra_failures})` },
    { gate: "no empty answers", kind: "HARD", pass: empty === 0, detail: `${empty} empty candidate answers` },
    { gate: "format kept (JSON)", kind: "HARD", pass: !policy.require_json_if_baseline_json || jsonKept === jsonBase.length, detail: jsonBase.length ? `${jsonKept}/${jsonBase.length} JSON answers stayed JSON` : "current answers aren't JSON" },
    { gate: "answers agree with current version", kind: "HARD", pass: agr >= policy.min_agreement, detail: `${Math.round(agr * 100)}% word overlap, policy needs ${Math.round(policy.min_agreement * 100)}%` },
    { gate: "cost", kind: "SOFT", pass: dCost <= policy.max_cost_increase_pct, detail: `${dCost >= 0 ? "+" : ""}${Math.round(dCost)}% per run (limit +${policy.max_cost_increase_pct}%)` },
    { gate: "speed", kind: "SOFT", pass: dLat <= policy.max_latency_increase_pct, detail: `${dLat >= 0 ? "+" : ""}${Math.round(dLat)}% (limit +${policy.max_latency_increase_pct}%)` },
    { gate: "answer length", kind: "SOFT", pass: Math.abs(dLen) <= policy.max_length_change_pct, detail: `${dLen >= 0 ? "+" : ""}${Math.round(dLen)}% (limit ±${policy.max_length_change_pct}%)` },
  ];
  const improves = dCost < -1 || dLat < -5 || C.failures < B.failures;
  if (policy.require_improvement) gates.push({ gate: "measurably better", kind: "SOFT", pass: improves, detail: improves ? "cheaper, faster or fewer failures" : "not cheaper, faster or more reliable" });

  const hardFail = gates.filter((g) => g.kind === "HARD" && !g.pass);
  const softFail = gates.filter((g) => g.kind === "SOFT" && !g.pass);
  let verdict: Verdict;
  if (hardFail.some((g) => g.gate === "enough evidence")) verdict = "INCONCLUSIVE";
  else if (hardFail.length) verdict = "REJECT";
  else if (softFail.length === 0) verdict = "ACCEPT";
  else verdict = softFail.length === 1 ? "INCONCLUSIVE" : "REJECT";

  const quality = Math.round(Math.max(0, Math.min(1, agr * (1 - empty / Math.max(1, pairs.length)))) * 100);
  return {
    verdict, gates,
    scores: { quality, agreement: agr, cost_delta_pct: dCost, latency_delta_pct: dLat, length_delta_pct: dLen, baseline: B, candidate: C, pairs: pairs.length },
  };
}
