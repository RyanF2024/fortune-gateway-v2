import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { runPlaybookStep, startPlaybookRun } from "@/lib/playbooks.functions";
import { normalizeConfig, type PbStepResult } from "@/lib/playbooks/types";
import type { EvalSummary } from "@/lib/playbooks/evaluate";
import { fmtMs, fmtUsd } from "@/lib/runtime-queries";

const inputCls = "w-full rounded-sm border border-border bg-obsidian px-3 py-2 text-sm";

export function PlaybookRunner({ playbookId, version, canRun, avgCost, agents = [] }: { agents?: { id: string; name: string }[]; playbookId: string; version: { id: string; version_number: number; configuration: unknown }; canRun: boolean; avgCost: number | null }) {
  const cfg = normalizeConfig(version.configuration);
  const start = useServerFn(startPlaybookRun);
  const step = useServerFn(runPlaybookStep);
  const qc = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>(Object.fromEntries(cfg.inputs.map((i) => [i.name, i.default_value ?? ""])));
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<PbStepResult[]>([]);
  const [final, setFinal] = useState<{ status: string; evaluation: EvalSummary | null; cost: number; latency_ms: number } | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [tech, setTech] = useState(false);
  const [agentId, setAgentId] = useState<string>("");

  const go = async () => {
    setRunning(true); setResults([]); setFinal(null);
    try {
      const s = await start({ data: { playbookId, versionId: version.id, inputs: values, ...(agentId ? { agentId } : {}) } });
      setRunId(s.runId);
      for (let i = 0; i < s.steps.length; i++) {
        const r = await step({ data: { runId: s.runId, index: i } });
        setResults((x) => [...x, r.step]);
        if (r.done) { setFinal({ status: r.status, evaluation: r.evaluation as EvalSummary | null, cost: r.cost, latency_ms: r.latency_ms }); break; }
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRunning(false);
      qc.invalidateQueries({ queryKey: ["playbook"] });
      qc.invalidateQueries({ queryKey: ["playbooks"] });
    }
  };

  const text = [...results].reverse().find((r) => r.status === "COMPLETED")?.text ?? "";
  return (
    <div className="space-y-6">
      <Panel title={`Run v${version.version_number}`}>
        <div className="space-y-3">
          {cfg.inputs.length === 0 ? <p className="text-sm text-muted-foreground">This playbook needs no inputs.</p> : cfg.inputs.map((i) => (
            <label key={i.name} className="block">
              <span className="mono-label">{i.label || i.name}{i.required ? " *" : ""}</span>
              {i.type === "long_text"
                ? <textarea className={`${inputCls} mt-1`} rows={4} value={values[i.name] ?? ""} onChange={(e) => setValues({ ...values, [i.name]: e.target.value })} />
                : <input className={`${inputCls} mt-1`} type={i.type === "number" ? "number" : i.type === "url" ? "url" : "text"} value={values[i.name] ?? ""} onChange={(e) => setValues({ ...values, [i.name]: e.target.value })} />}
            </label>
          ))}
          {agents.length ? (
            <label className="block">
              <span className="mono-label">run for agent</span>
              <select className={`${inputCls} mt-1`} value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                <option value="">No agent</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          ) : null}
          <div className="flex items-center gap-4">
            <button disabled={!canRun || running} className="rounded-sm bg-runtime px-5 py-2.5 font-mono text-[11px] tracking-[0.14em] text-primary-foreground uppercase disabled:opacity-50" onClick={go}>{running ? "Running…" : "Run playbook"}</button>
            {avgCost !== null ? <span className="text-sm text-muted-foreground">Usually costs about {fmtUsd(avgCost)}</span> : null}
            {!canRun ? <span className="text-xs text-muted-foreground">You need developer rights to run playbooks.</span> : null}
          </div>
        </div>
      </Panel>

      {(running || results.length > 0) ? (
        <Panel title="Progress">
          <div className="space-y-2">
            {cfg.steps.map((s, i) => {
              const r = results[i];
              const active = running && i === results.length;
              return (
                <div key={s.id} className="flex items-center justify-between gap-3 border border-border px-3 py-2">
                  <span className="text-sm"><span className="mr-2 font-mono text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>{s.name}</span>
                  {r ? <StatusCapsule tone={r.status === "COMPLETED" ? "verified" : r.status === "SKIPPED" ? "attention" : "blocked"}>{r.status === "COMPLETED" ? `done · ${fmtMs(r.latency_ms)}` : r.status.toLowerCase()}</StatusCapsule>
                    : active ? <StatusCapsule tone="runtime" pulse>working</StatusCapsule> : <span className="mono-label">waiting</span>}
                </div>
              );
            })}
          </div>
          {results.find((r) => r.error) ? <p className="mt-3 text-sm text-blocked">{results.find((r) => r.error)!.error}</p> : null}
        </Panel>
      ) : null}

      {final ? (
        <Panel title="Result">
          {text ? <pre className="max-h-[480px] overflow-auto whitespace-pre-wrap border border-border bg-obsidian p-4 font-sans text-sm">{text}</pre> : <p className="text-sm text-muted-foreground">No output.</p>}
          <div className="mt-4 flex flex-wrap items-center gap-6 text-sm">
            <span>Cost {fmtUsd(final.cost)}</span><span>Time {fmtMs(final.latency_ms)}</span>
            {final.evaluation && final.evaluation.total > 0 ? <StatusCapsule tone={final.evaluation.passed ? "verified" : "blocked"}>{final.evaluation.passed ? "passed checks" : "failed checks"} · {final.evaluation.passed_count}/{final.evaluation.total}</StatusCapsule> : null}
            <button className="mono-label hover:text-foreground" onClick={() => setTech((t) => !t)}>{tech ? "hide" : "show"} technical details</button>
          </div>
          {avgCost !== null && final.cost > avgCost * 1.5 ? <p className="mt-3 border-l-2 border-improve pl-3 text-sm"><span className="mono-label mr-2 text-improve">insight</span>This run cost {(final.cost / avgCost).toFixed(1)}× the usual for this playbook. Longer inputs or more steps usually explain it.</p> : null}
          {final.evaluation?.results.length ? (
            <ul className="mt-4 space-y-1">
              {final.evaluation.results.map((r, i) => <li key={i} className="text-sm"><span className={r.passed ? "text-verified" : "text-blocked"}>{r.passed ? "✓" : "✗"}</span> {r.detail}{r.required ? "" : " (optional)"}</li>)}
            </ul>
          ) : null}
          {tech ? (
            <div className="mt-4 space-y-1 font-mono text-xs text-muted-foreground">
              <div>run {runId}</div>
              {results.map((r) => r.ai_task_id ? <div key={r.step_id}>{r.name}: <Link to="/app/runs/$id" params={{ id: r.ai_task_id }} className="text-runtime hover:underline">{r.ai_task_id.slice(0, 8)}</Link> · {r.model} · {r.tokens_input + r.tokens_output} tokens · {fmtUsd(r.cost)}</div> : null)}
            </div>
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}
