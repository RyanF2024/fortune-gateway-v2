// Pure, deterministic Playbook evaluation. Same result + same rules → same verdict. No AI.
import type { PbEvaluation } from "./types";

export type EvalResult = { name: string; type: string; required: boolean; passed: boolean; detail: string };
export type EvalSummary = { passed: boolean; total: number; passed_count: number; results: EvalResult[] };

export function evaluateRun(rules: PbEvaluation[], run: { text: string; cost: number; latency_ms: number }): EvalSummary {
  const t = run.text ?? "";
  const results = rules.map((r): EvalResult => {
    const n = Number(r.value);
    let passed = false; let detail = "";
    switch (r.type) {
      case "contains": passed = t.toLowerCase().includes(r.value.toLowerCase()); detail = passed ? `Contains “${r.value}”.` : `Missing “${r.value}”.`; break;
      case "not_contains": passed = !t.toLowerCase().includes(r.value.toLowerCase()); detail = passed ? `Does not contain “${r.value}”.` : `Contains “${r.value}”.`; break;
      case "min_length": passed = t.length >= n; detail = `${t.length} characters (minimum ${n}).`; break;
      case "max_length": passed = t.length <= n; detail = `${t.length} characters (maximum ${n}).`; break;
      case "valid_json": try { JSON.parse(t.slice(t.indexOf("{") >= 0 ? t.indexOf("{") : t.indexOf("["))); passed = true; detail = "Valid JSON."; } catch { passed = false; detail = "Not valid JSON."; } break;
      case "max_cost_usd": passed = run.cost <= n; detail = `$${run.cost.toFixed(4)} (limit $${n}).`; break;
      case "max_latency_ms": passed = run.latency_ms <= n * 1000; detail = `${(run.latency_ms / 1000).toFixed(1)}s (limit ${n}s).`; break;
    }
    return { name: r.name || r.type, type: r.type, required: r.required, passed, detail };
  });
  const passed_count = results.filter((r) => r.passed).length;
  return { passed: results.every((r) => r.passed || !r.required), total: results.length, passed_count, results };
}
