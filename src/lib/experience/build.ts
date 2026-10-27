import { classifyOutcome, type EvalRow } from "@/lib/outcome/evaluate";
import { EXPERIENCE_SPEC_VERSION, LIMITS, type ExperienceSpec } from "./contracts";

type Task = { id: string; status: string; output?: unknown; error_code?: string | null; cost_amount?: number | string | null; latency_ms?: number | null; input_tokens?: number | null; output_tokens?: number | null };
type Exec = { attempt_number: number; status: string; error_code?: string | null; latency_ms?: number | null; total_tokens?: number | null; actual_cost?: number | string | null; dispatch_evidence?: any };

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export function resultState(t: Task | null): ExperienceSpec["resultState"] {
  if (!t) return "UNAVAILABLE";
  if (t.status === "COMPLETED") return Array.isArray(t.output) && t.output.length ? "COMPLETED" : "PARTIAL";
  if (["FAILED", "TIMEOUT", "CANCELLED"].includes(t.status)) return "FAILED";
  return "IN_PROGRESS";
}

/**
 * Deterministic run → experience spec. Disclosure: never includes the input prompt,
 * event payloads, credentials or dispatch internals; output is clipped plain text.
 */
export function buildRunExperience(task: Task, execs: Exec[], evals: EvalRow[]): ExperienceSpec {
  const rs = resultState(task);
  const outcome = classifyOutcome(evals);
  const output = Array.isArray(task.output) ? task.output.map((m: any) => (typeof m?.content === "string" ? m.content : "")).join("\n") : "";
  const technical = evals.find((e) => e.definition_key === "technical" && e.status === "COMPLETED");
  const human = evals.find((e) => e.definition_key.startsWith("human") && e.status === "COMPLETED");
  const costKnown = execs.every((e) => e.dispatch_evidence?.cost_known !== false);
  return {
    specVersion: EXPERIENCE_SPEC_VERSION, capability: "run_evidence_report", generatedBy: "DETERMINISTIC",
    source: { kind: "ai_task", id: task.id }, resultState: rs, outcomeState: outcome.state,
    blocks: [
      { kind: "report", title: "Result", sections: [
        { heading: "Execution", body: `Run status ${task.status}${task.error_code ? ` (${task.error_code})` : ""}. Execution status says the request finished; it does not prove the answer is correct.` },
        { heading: "Outcome", body: `${outcome.state.replace("_", " ")} — ${outcome.reason}` },
        { heading: "Output (model text, unverified)", body: output ? clip(output, LIMITS.textChars) : "No output was produced." },
      ] },
      { kind: "table", title: "Attempts", interactions: ["table.sort", "table.filter"],
        columns: [{ key: "attempt", label: "#", type: "number" }, { key: "status", label: "Status", type: "text" }, { key: "latency_ms", label: "Latency ms", type: "number" }, { key: "tokens", label: "Tokens", type: "number" }, { key: "cost_usd", label: "Cost USD", type: "number" }],
        rows: execs.slice(0, LIMITS.rows).map((e) => ({
          attempt: e.attempt_number, status: clip(e.error_code ?? e.status, LIMITS.cellChars), latency_ms: e.latency_ms ?? null, tokens: e.total_tokens ?? null,
          cost_usd: e.dispatch_evidence?.cost_known === false ? null : (Number.isFinite(Number(e.actual_cost)) ? Number(e.actual_cost) : null),
        })) },
      { kind: "evidence", title: "Evidence", items: [
        { label: "Technical check", state: technical ? "VERIFIED" : "MISSING", note: technical ? `Conclusion ${technical.conclusion}` : "No technical evaluation recorded." },
        { label: "Human rating", state: human ? "VERIFIED" : "MISSING", note: human ? `Conclusion ${human.conclusion}` : "Nobody has rated this run." },
        { label: "Attempt records", state: execs.length ? "VERIFIED" : "MISSING", note: `${execs.length} recorded attempt(s).` },
        { label: "Cost", state: costKnown ? (execs.length ? "VERIFIED" : "MISSING") : "PARTIAL", note: costKnown ? "Charges come from recorded usage." : "Some remote cost is unknown — not shown as zero." },
        { label: "Run trace", state: "VERIFIED", note: "Full trace on this page.", ref: `/app/runs/${task.id}` },
      ] },
    ],
  };
}
