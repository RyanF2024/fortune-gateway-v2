import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { analysePlaybookRuns, type PlaybookRunEvidence } from "@/lib/playbooks/analyse";
import { runPlaybookStep, startPlaybookRun } from "@/lib/playbooks.functions";
import { normalizeConfig, type PbStepResult } from "@/lib/playbooks/types";
import { fmtMs, fmtUsd } from "@/lib/runtime-queries";
import { fieldCls } from "@/lib/ui-classes";

type Version = { id: string; version_number: number; configuration: unknown; status: string };
type TrialResult = { runId: string; version: number; status: string; text: string; cost: number; latency: number; passed: boolean | null; checks: string };

export function PlaybookSuggestions({ runs, canImprove, onImprove }: { runs: PlaybookRunEvidence[]; canImprove: boolean; onImprove: () => void }) {
  const suggestions = useMemo(() => analysePlaybookRuns(runs), [runs]);
  return (
    <Panel title="Improvement suggestions">
      {runs.length < 2 ? <p className="text-sm text-muted-foreground">Run this playbook a few times to get evidence-based suggestions.</p>
        : suggestions.length === 0 ? <p className="text-sm text-muted-foreground">No repeated failures or meaningful cost and time regressions were found in recent runs.</p>
          : <div className="space-y-4">{suggestions.map((suggestion) => (
            <div key={suggestion.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border pb-4 last:border-0 last:pb-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-medium">{suggestion.title}</h3><StatusCapsule tone={suggestion.priority === "high" ? "blocked" : suggestion.priority === "medium" ? "attention" : "improve"}>{suggestion.priority}</StatusCapsule></div>
                <p className="mt-1 text-sm text-muted-foreground">{suggestion.detail}</p>
                <p className="mt-2 font-mono text-xs">{suggestion.evidence}</p>
              </div>
              {canImprove ? <button className="mono-label shrink-0 text-runtime hover:underline" onClick={onImprove}>start draft</button> : null}
            </div>
          ))}</div>}
    </Panel>
  );
}

export function VersionTrial({ playbookId, current, versions, agents, canRun }: { playbookId: string; current: Version; versions: Version[]; agents: { id: string; name: string }[]; canRun: boolean }) {
  const choices = versions.filter((version) => version.status === "PUBLISHED" && version.id !== current.id);
  const [otherId, setOtherId] = useState(choices[0]?.id ?? "");
  const other = choices.find((version) => version.id === otherId) ?? null;
  const inputs = useMemo(() => {
    const all = [...normalizeConfig(current.configuration).inputs, ...normalizeConfig(other?.configuration).inputs];
    return [...new Map(all.map((input) => [input.name, input])).values()];
  }, [current.configuration, other?.configuration]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [agentId, setAgentId] = useState("");
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<TrialResult[]>([]);
  const start = useServerFn(startPlaybookRun);
  const step = useServerFn(runPlaybookStep);
  const qc = useQueryClient();

  const execute = async (version: Version): Promise<TrialResult> => {
    const started = await start({ data: { playbookId, versionId: version.id, inputs: values, ...(agentId ? { agentId } : {}) } });
    const steps: PbStepResult[] = [];
    let final: Awaited<ReturnType<typeof step>> | null = null;
    for (let index = 0; index < started.steps.length; index += 1) {
      final = await step({ data: { runId: started.runId, index } });
      steps.push(final.step);
      if (final.done) break;
    }
    const evaluation = final?.evaluation as { total?: number; passed?: boolean; passed_count?: number } | null;
    return {
      runId: started.runId,
      version: version.version_number,
      status: final?.status ?? "FAILED",
      text: [...steps].reverse().find((result) => result.status === "COMPLETED")?.text ?? "",
      cost: final?.cost ?? 0,
      latency: final?.latency_ms ?? 0,
      passed: evaluation?.total ? Boolean(evaluation.passed) : null,
      checks: evaluation?.total ? `${evaluation.passed_count ?? 0}/${evaluation.total}` : "—",
    };
  };

  const runTrial = async () => {
    if (!other) return;
    setRunning(true); setResults([]);
    try {
      const baseline = await execute(other);
      setResults([baseline]);
      const candidate = await execute(current);
      setResults([baseline, candidate]);
      toast.success("Version trial complete");
    } catch (error) { toast.error((error as Error).message); }
    finally { setRunning(false); qc.invalidateQueries({ queryKey: ["playbook"] }); qc.invalidateQueries({ queryKey: ["playbooks"] }); }
  };

  if (!choices.length) return <Panel title="Version trial"><p className="text-sm text-muted-foreground">Publish a second version to run a matched-input comparison.</p></Panel>;
  return (
    <Panel title="Version trial">
      <p className="mb-4 text-sm text-muted-foreground">Run the same inputs against two published versions. Both runs appear in history and normal usage costs apply.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="mono-label">compare</span><select className={`${fieldCls} mt-1`} value={otherId} onChange={(event) => { setOtherId(event.target.value); setResults([]); }}>{choices.map((version) => <option key={version.id} value={version.id}>v{version.version_number}</option>)}</select></label>
        <div><span className="mono-label">against</span><div className={`${fieldCls} mt-1`}>v{current.version_number} (current)</div></div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {inputs.map((input) => <label key={input.name} className={input.type === "long_text" ? "sm:col-span-2" : ""}><span className="mono-label">{input.label || input.name}{input.required ? " *" : ""}</span>{input.type === "long_text" ? <textarea className={`${fieldCls} mt-1`} rows={3} value={values[input.name] ?? input.default_value ?? ""} onChange={(event) => setValues({ ...values, [input.name]: event.target.value })} /> : <input className={`${fieldCls} mt-1`} value={values[input.name] ?? input.default_value ?? ""} onChange={(event) => setValues({ ...values, [input.name]: event.target.value })} />}</label>)}
      </div>
      {agents.length ? <label className="mt-3 block"><span className="mono-label">run for agent</span><select className={`${fieldCls} mt-1`} value={agentId} onChange={(event) => setAgentId(event.target.value)}><option value="">No agent</option>{agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select></label> : null}
      <button disabled={!canRun || running} className="mt-4 w-full rounded-sm bg-runtime px-4 py-2.5 font-mono text-[11px] uppercase text-primary-foreground disabled:opacity-50 sm:w-auto" onClick={runTrial}>{running ? results.length ? "Running current version…" : "Running comparison version…" : "Run version trial"}</button>
      {results.length ? <div className="mt-6 grid gap-4 lg:grid-cols-2">{results.map((result) => <div key={result.runId} className="min-w-0 border border-border p-3"><div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h3 className="font-mono text-sm">v{result.version}</h3><StatusCapsule tone={result.status === "COMPLETED" ? "verified" : "blocked"}>{result.status.toLowerCase()}</StatusCapsule></div><div className="mt-3 flex flex-wrap gap-4 font-mono text-xs text-muted-foreground"><span>{fmtUsd(result.cost)}</span><span>{fmtMs(result.latency)}</span><span>{result.passed == null ? "no checks" : `${result.checks} checks passed`}</span></div><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap border-t border-border pt-3 font-sans text-sm">{result.text || "No output."}</pre></div>)}</div> : null}
    </Panel>
  );
}