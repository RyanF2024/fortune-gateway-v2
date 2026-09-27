// Improve step 2: experiences + rule-based diagnoses + version-to-version change explanation.
// Pure, deterministic functions over RLS-scoped telemetry. No AI decides anything here.

export type ImpTask = {
  id: string; status: string; created_at: string; cost_amount: number; latency_ms: number | null;
  input_tokens: number; output_tokens: number; error_code: string | null; agent_id: string | null;
  metadata: Record<string, any> | null;
};
export type ImpFeedback = { id: string; task_id: string; agent_version_id: string | null; rating: number; correction: string | null; comment: string | null; source: string; created_at: string };
export type ImpVersion = {
  id: string; agent_id: string; version_number: number; parent_version_id: string | null; change_notes: string; source: string;
  created_at: string; model_identifier: string | null; reasoning_effort: string | null; cache_enabled: boolean; tool_slugs: string[]; system_prompt: string;
};
export type ImpModel = { model_identifier: string; input_cost_per_unit: number; output_cost_per_unit: number };

export type Experience = { id: string; kind: "FAILURE" | "NEGATIVE_FEEDBACK" | "CORRECTION" | "POSITIVE_FEEDBACK" | "SLOW_RUN"; at: string; versionId: string | null; taskId: string; detail: string };
export type Hypothesis = { text: string; evidence: string; confidence: "low" | "medium" | "high" };
export type Diagnosis = { id: string; rule: string; severity: "info" | "warn" | "high"; versionId: string; title: string; hypotheses: Hypothesis[]; taskIds: string[] };

export type VStat = { runs: number; ok: number; failed: number; cost: number; latSum: number; latN: number; lat: number[]; inTok: number; outTok: number; cacheHits: number; up: number; down: number };

const vid = (t: ImpTask) => (t.metadata?.['agent_version_id'] as string | undefined) ?? null;
const FAILED = new Set(["FAILED", "TIMEOUT"]);
const SLOW_MS = 15000;

export function versionStats(tasks: ImpTask[], fb: ImpFeedback[]) {
  const m = new Map<string, VStat>();
  const get = (id: string) => { let s = m.get(id); if (!s) { s = { runs: 0, ok: 0, failed: 0, cost: 0, latSum: 0, latN: 0, lat: [], inTok: 0, outTok: 0, cacheHits: 0, up: 0, down: 0 }; m.set(id, s); } return s; };
  for (const t of tasks) {
    const id = vid(t); if (!id) continue;
    const s = get(id); s.runs++;
    if (t.status === "COMPLETED") s.ok++; if (FAILED.has(t.status)) s.failed++;
    s.cost += Number(t.cost_amount || 0); s.inTok += t.input_tokens || 0; s.outTok += t.output_tokens || 0;
    if (t.metadata?.['cache_hit']) s.cacheHits++;
    if (t.latency_ms != null && t.status === "COMPLETED") { s.latSum += t.latency_ms; s.latN++; s.lat.push(t.latency_ms); }
  }
  for (const f of fb) { if (!f.agent_version_id) continue; const s = get(f.agent_version_id); f.rating > 0 ? s.up++ : s.down++; }
  return m;
}

export const p95 = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(0.95 * s.length))]!; };

/** Experience records: the raw signals that diagnoses are built from. */
export function experiences(tasks: ImpTask[], fb: ImpFeedback[]): Experience[] {
  const out: Experience[] = [];
  for (const t of tasks) {
    if (!vid(t) && !t.agent_id) continue;
    if (FAILED.has(t.status)) out.push({ id: `f-${t.id}`, kind: "FAILURE", at: t.created_at, versionId: vid(t), taskId: t.id, detail: t.error_code ?? t.status });
    else if ((t.latency_ms ?? 0) > SLOW_MS) out.push({ id: `s-${t.id}`, kind: "SLOW_RUN", at: t.created_at, versionId: vid(t), taskId: t.id, detail: `${Math.round((t.latency_ms ?? 0) / 1000)}s` });
  }
  for (const f of fb) {
    const kind = f.correction ? "CORRECTION" : f.rating < 0 ? "NEGATIVE_FEEDBACK" : "POSITIVE_FEEDBACK";
    out.push({ id: `fb-${f.id}`, kind, at: f.created_at, versionId: f.agent_version_id, taskId: f.task_id, detail: f.comment || (f.correction ? "corrected answer supplied" : f.rating > 0 ? "thumbs up" : "thumbs down") + ` · ${f.source.toLowerCase()}` });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };

/** Fixed-rule diagnoses per agent version. Each carries several evidence-backed hypotheses. */
export function diagnose(tasks: ImpTask[], fb: ImpFeedback[], versions: ImpVersion[]): Diagnosis[] {
  const stats = versionStats(tasks, fb);
  const byV = new Map<string, ImpTask[]>();
  for (const t of tasks) { const id = vid(t); if (id) (byV.get(id) ?? byV.set(id, []).get(id)!).push(t); }
  const cps = [...stats.values()].filter((s) => s.ok >= 3).map((s) => s.cost / s.ok);
  const orgCps = median(cps);
  const out: Diagnosis[] = [];
  for (const v of versions) {
    const s = stats.get(v.id); const ts = byV.get(v.id) ?? [];
    if (!s || s.runs === 0) continue;
    const finished = s.ok + s.failed;

    // 1. Failure cluster
    const codes = new Map<string, ImpTask[]>();
    for (const t of ts) if (FAILED.has(t.status)) { const c = t.error_code ?? t.status; (codes.get(c) ?? codes.set(c, []).get(c)!).push(t); }
    for (const [code, list] of codes) {
      if (list.length < 3 || list.length / Math.max(1, finished) < 0.1) continue;
      const retryable = /RATE|TIMEOUT|5\d\d|UNAVAILABLE|PROVIDER/.test(code);
      out.push({ id: `fail-${v.id}-${code}`, rule: "FAILURE_CLUSTER", severity: list.length / finished > 0.25 ? "high" : "warn", versionId: v.id,
        title: `${list.length} runs failed with ${code} (${Math.round((list.length / finished) * 100)}% of finished runs)`,
        hypotheses: [
          retryable ? { text: "Provider capacity or timeouts — more retries or a backup model would recover these.", evidence: `error code ${code} is a retryable class`, confidence: "medium" }
                    : { text: "The request shape or instruction prompt triggers a non-retryable error.", evidence: `error code ${code} is not retryable`, confidence: "medium" },
          { text: "A recent version change introduced the failures.", evidence: v.parent_version_id ? `compare with the previous version's failure rate` : "this is the first version — no earlier baseline", confidence: "low" },
        ], taskIds: list.map((t) => t.id) });
    }

    // 2. High cost per success
    if (s.ok >= 3 && orgCps > 0) {
      const c = s.cost / s.ok;
      if (c > orgCps * 2) out.push({ id: `cost-${v.id}`, rule: "HIGH_COST_PER_SUCCESS", severity: c > orgCps * 4 ? "high" : "warn", versionId: v.id,
        title: `Cost per successful run is ${(c / orgCps).toFixed(1)}× the organisation median`,
        hypotheses: [
          { text: "The model is more expensive than the task needs.", evidence: `model ${v.model_identifier ?? "tier default"}`, confidence: "medium" },
          { text: "The thinking level is higher than needed and inflates output tokens.", evidence: `thinking ${v.reasoning_effort ?? "tier"}, avg ${Math.round(s.outTok / s.runs)} output tokens`, confidence: v.reasoning_effort && /high|max/.test(v.reasoning_effort) ? "medium" : "low" },
          { text: "Failed attempts add cost without producing answers.", evidence: `${s.failed} failed of ${s.runs}`, confidence: s.failed > 0 ? "medium" : "low" },
        ], taskIds: ts.filter((t) => t.status === "COMPLETED").map((t) => t.id) });
    }

    // 3. Excess context
    const avgIn = s.inTok / s.runs, avgOut = s.outTok / s.runs;
    if (s.runs >= 3 && avgIn > 4000 && avgIn > avgOut * 20) out.push({ id: `ctx-${v.id}`, rule: "EXCESS_CONTEXT", severity: avgIn > 16000 ? "high" : "warn", versionId: v.id,
      title: `Average prompt is ${Math.round(avgIn)} tokens for ${Math.round(avgOut)} tokens of answer`,
      hypotheses: [
        { text: "The instruction prompt is long and repeated on every run.", evidence: `instruction prompt ≈ ${Math.round(v.system_prompt.length / 4)} tokens`, confidence: v.system_prompt.length > 8000 ? "high" : "low" },
        { text: "Callers send more history or documents than the answer uses.", evidence: `input/output ratio ${Math.round(avgIn / Math.max(1, avgOut))}:1`, confidence: "medium" },
      ], taskIds: ts.filter((t) => t.input_tokens > 4000).map((t) => t.id) });

    // 4. Slow
    const p = p95(s.lat);
    if (s.latN >= 3 && p != null && p > SLOW_MS) out.push({ id: `slow-${v.id}`, rule: "SLOW_RESPONSES", severity: p > 45000 ? "high" : "warn", versionId: v.id,
      title: `p95 response time is ${(p / 1000).toFixed(1)}s`,
      hypotheses: [
        { text: "The thinking level adds latency.", evidence: `thinking ${v.reasoning_effort ?? "tier"}`, confidence: v.reasoning_effort && /high|max/.test(v.reasoning_effort) ? "high" : "low" },
        { text: "Long answers take longer to generate.", evidence: `avg ${Math.round(avgOut)} output tokens`, confidence: avgOut > 1500 ? "medium" : "low" },
        { text: "A faster model would meet the need.", evidence: `model ${v.model_identifier ?? "tier default"}`, confidence: "low" },
      ], taskIds: ts.filter((t) => (t.latency_ms ?? 0) > SLOW_MS).map((t) => t.id) });

    // 5. Low feedback
    const rated = s.up + s.down;
    if (rated >= 3 && s.up / rated < 0.6) {
      const fbs = fb.filter((f) => f.agent_version_id === v.id && f.rating < 0);
      const corr = fbs.filter((f) => f.correction).length;
      out.push({ id: `fb-${v.id}`, rule: "LOW_FEEDBACK", severity: s.up / rated < 0.4 ? "high" : "warn", versionId: v.id,
        title: `Only ${Math.round((s.up / rated) * 100)}% positive feedback (${rated} ratings)`,
        hypotheses: [
          { text: "The instruction prompt misses what users expect.", evidence: `${s.down} thumbs down`, confidence: "medium" },
          { text: "Corrected answers show a repeatable gap that a prompt change could close.", evidence: `${corr} corrected answers supplied`, confidence: corr >= 2 ? "high" : "low" },
        ], taskIds: fbs.map((f) => f.task_id) });
    }
  }
  const rank = { high: 0, warn: 1, info: 2 } as const;
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export type ChangeExplanation = {
  settings: { field: string; from: string; to: string }[];
  cost: { from: number | null; to: number | null; priceEffect: number | null; volumeEffect: number | null; reasons: string[] };
  speed: { from: number | null; to: number | null; reasons: string[] };
  enoughData: boolean;
};

/** Explain why a version's cost per run and speed differ from its parent — settings diff + price/volume decomposition. */
export function explainChange(child: ImpVersion, parent: ImpVersion | undefined, stats: Map<string, VStat>, models: ImpModel[]): ChangeExplanation {
  const settings: ChangeExplanation["settings"] = [];
  const add = (field: string, a: unknown, b: unknown) => { const f = String(a ?? "default"), t = String(b ?? "default"); if (f !== t) settings.push({ field, from: f, to: t }); };
  if (parent) {
    add("model", parent.model_identifier, child.model_identifier);
    add("thinking level", parent.reasoning_effort, child.reasoning_effort);
    add("saved answers", parent.cache_enabled ? "on" : "off", child.cache_enabled ? "on" : "off");
    add("tools", parent.tool_slugs.join(", ") || "none", child.tool_slugs.join(", ") || "none");
    if (parent.system_prompt !== child.system_prompt) settings.push({ field: "instruction prompt", from: `${parent.system_prompt.length} chars`, to: `${child.system_prompt.length} chars` });
  }
  const a = parent ? stats.get(parent.id) : undefined, b = stats.get(child.id);
  const enoughData = !!a && !!b && a.runs >= 1 && b.runs >= 1;
  const per = (s?: VStat) => (s && s.runs ? s.cost / s.runs : null);
  const lat = (s?: VStat) => (s && s.latN ? s.latSum / s.latN : null);
  const price = (id: string | null) => models.find((m) => m.model_identifier === id);
  const costReasons: string[] = [], speedReasons: string[] = [];
  let priceEffect: number | null = null, volumeEffect: number | null = null;
  if (enoughData && parent) {
    const pa = price(parent.model_identifier), pb = price(child.model_identifier);
    const inA = a!.inTok / a!.runs, outA = a!.outTok / a!.runs, inB = b!.inTok / b!.runs, outB = b!.outTok / b!.runs;
    if (pa && pb) {
      const rate = (m: ImpModel, i: number, o: number) => (i * Number(m.input_cost_per_unit) + o * Number(m.output_cost_per_unit)) / 1e6;
      priceEffect = rate(pb, inA, outA) - rate(pa, inA, outA);
      volumeEffect = rate(pb, inB, outB) - rate(pb, inA, outA);
      if (Math.abs(priceEffect) > 1e-9) costReasons.push(`Model price change ${priceEffect > 0 ? "adds" : "saves"} about $${Math.abs(priceEffect).toFixed(5)} per run at the old token volume.`);
    }
    const dIn = inB - inA, dOut = outB - outA;
    if (Math.abs(dIn) >= 1) costReasons.push(`Prompt tokens ${dIn > 0 ? "up" : "down"} ${Math.abs(Math.round(dIn))} per run (${Math.round(inA)} → ${Math.round(inB)}).`);
    if (Math.abs(dOut) >= 1) costReasons.push(`Answer tokens ${dOut > 0 ? "up" : "down"} ${Math.abs(Math.round(dOut))} per run (${Math.round(outA)} → ${Math.round(outB)}).`);
    const chA = a!.cacheHits / a!.runs, chB = b!.cacheHits / b!.runs;
    if (Math.abs(chB - chA) >= 0.05) { const t = `Saved-answer rate ${Math.round(chA * 100)}% → ${Math.round(chB * 100)}%.`; costReasons.push(t); speedReasons.push(t); }
    const fA = a!.failed / a!.runs, fB = b!.failed / b!.runs;
    if (Math.abs(fB - fA) >= 0.05) costReasons.push(`Failure rate ${Math.round(fA * 100)}% → ${Math.round(fB * 100)}% (failed attempts still cost).`);
    if (parent.model_identifier !== child.model_identifier) speedReasons.push(`Different model (${parent.model_identifier ?? "tier default"} → ${child.model_identifier ?? "tier default"}).`);
    if (parent.reasoning_effort !== child.reasoning_effort) speedReasons.push(`Thinking level ${parent.reasoning_effort ?? "tier"} → ${child.reasoning_effort ?? "tier"}; higher levels think longer.`);
    if (Math.abs(dOut) >= 50) speedReasons.push(`${dOut > 0 ? "Longer" : "Shorter"} answers take ${dOut > 0 ? "more" : "less"} time to generate.`);
    if (!costReasons.length) costReasons.push("No measurable driver — differences are within normal run-to-run variation.");
    if (!speedReasons.length) speedReasons.push("No setting that affects speed changed — differences likely reflect provider load.");
  }
  return { settings, cost: { from: per(a), to: per(b), priceEffect, volumeEffect, reasons: costReasons }, speed: { from: lat(a), to: lat(b), reasons: speedReasons }, enoughData };
}
