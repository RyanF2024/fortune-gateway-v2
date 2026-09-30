import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { createPlaybookFromObjective } from "@/lib/playbooks.functions";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { planObjective, runObjective, savePlan, type PlanStep } from "@/lib/work.functions";
import { StatusCapsule } from "@/components/gateway/primitives";

const EXAMPLES = [
  "Analyse these customer interviews",
  "Research competitors",
  "Turn this product brief into a launch plan",
  "Review these documents for risks",
  "Process these support tickets",
  "Compare these datasets",
];
const SAMPLE = {
  objective: "Analyse a sample customer dataset and identify the three biggest reasons customers churn.",
  source: "customer,plan,months,tickets,last_nps,churned\nA-101,PRO,14,2,9,no\nA-102,FREE,2,5,3,yes\nA-103,BUILD,6,7,4,yes\nA-104,PRO,22,1,10,no\nA-105,FREE,1,0,6,yes\nA-106,BUILD,9,4,5,yes\nA-107,PRO,3,6,2,yes\nA-108,BUILD,18,1,8,no",
  output: "Short report with 3 findings and recommendations",
};

type Estimate = { cost_usd: number; seconds: number };
type Result = { ok: boolean; text: string; cost_usd: number; latency_ms: number | null; model: string | null; tokens: number; error: string | null; cache_hit: boolean; taskId: string | null };
type Stage = "compose" | "planning" | "plan" | "running" | "result";

export function Workspace({ orgId, objectiveId }: { orgId: string; objectiveId?: string | undefined }) {
  const plan = useServerFn(planObjective);
  const save = useServerFn(savePlan);
  const run = useServerFn(runObjective);
  const qc = useQueryClient();
  const toPlaybook = useServerFn(createPlaybookFromObjective);
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>("compose");
  const [objective, setObjective] = useState("");
  const [source, setSource] = useState("");
  const [output, setOutput] = useState("");
  const [constraints, setConstraints] = useState("");
  const [budget, setBudget] = useState("");
  const [showAdv, setShowAdv] = useState(false);
  const [id, setId] = useState<string | undefined>();
  const [steps, setSteps] = useState<PlanStep[]>([]);
  const [est, setEst] = useState<Estimate | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [showTech, setShowTech] = useState(false);

  useEffect(() => {
    if (!objectiveId) return;
    supabase.from("work_objectives").select("*").eq("id", objectiveId).maybeSingle().then(({ data }) => {
      if (!data) return;
      setId(data.id); setObjective(data.objective); setOutput(data.output_pref);
      setSource((data.inputs as { source?: string })?.source ?? "");
      setSteps((data.plan as PlanStep[]) ?? []); setEst(data.estimate as Estimate);
      if (data.last_result) setResult({ ...(data.last_result as Result), taskId: data.last_task_id, ok: data.status === "COMPLETED" });
      setStage((data.plan as PlanStep[])?.length ? "plan" : "compose");
    });
  }, [objectiveId]);

  const saveAsPlaybook = async () => {
    if (!id) return;
    const name = prompt("Name this playbook", objective.slice(0, 60));
    if (!name || name.trim().length < 2) return;
    try {
      const r = await toPlaybook({ data: { objectiveId: id, name: name.trim() } });
      toast.success("Draft playbook created — review it, then publish");
      navigate({ to: "/app/playbooks/$id", params: { id: r.id }, search: { tab: "edit" } });
    } catch (e) { toast.error((e as Error).message); }
  };

  const doPlan = async (o = objective, s = source, out = output) => {
    if (o.trim().length < 3) { toast.error("Describe the work you need done."); return; }
    setStage("planning");
    try {
      const r = await plan({ data: { orgId, id, objective: o, source: s || undefined, output_pref: out || undefined, advanced: { constraints: constraints || undefined, budget_usd: budget ? Number(budget) : undefined } } });
      setId(r.id); setSteps(r.steps); setEst(r.estimate); setResult(null); setStage("plan");
      qc.invalidateQueries({ queryKey: ["work-history"] });
    } catch (e) { toast.error((e as Error).message); setStage("compose"); }
  };
  const doRun = async () => {
    if (!id) return;
    setStage("running");
    try {
      await save({ data: { id, steps, output_pref: output } });
      const r = await run({ data: { id } });
      setResult(r); setStage("result");
      qc.invalidateQueries({ queryKey: ["work-history"] });
      if (!r.ok) toast.error(r.error ?? "The run failed.");
    } catch (e) { toast.error((e as Error).message); setStage("plan"); }
  };
  const sample = () => { setObjective(SAMPLE.objective); setSource(SAMPLE.source); setOutput(SAMPLE.output); doPlan(SAMPLE.objective, SAMPLE.source, SAMPLE.output); };
  const reset = () => { setStage("compose"); setId(undefined); setSteps([]); setEst(null); setResult(null); setObjective(""); setSource(""); setOutput(""); };
  const move = (i: number, d: -1 | 1) => setSteps((s) => { const n = [...s]; const j = i + d; if (j < 0 || j >= n.length) return s; const t = n[i]!; n[i] = n[j]!; n[j] = t; return n; });
  const edit = (i: number, v: Partial<PlanStep>) => setSteps((s) => s.map((x, k) => (k === i ? { ...x, ...v } : x)));

  const overBudget = budget && est && est.cost_usd > Number(budget);

  return (
    <section className="panel p-5 sm:p-6">
      {stage === "compose" || stage === "planning" ? (
        <>
          <div className="mono-label text-runtime">objective</div>
          <h2 className="mt-2 text-2xl font-medium tracking-tight sm:text-3xl">What do you want Gateway to accomplish?</h2>
          <textarea
            value={objective} onChange={(e) => setObjective(e.target.value)} rows={4} disabled={stage === "planning"}
            placeholder="Describe the work you need done..."
            className="mt-4 w-full resize-y rounded-sm border border-border bg-void p-3 text-base outline-none focus:border-runtime"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            {EXAMPLES.map((x) => (
              <button key={x} onClick={() => setObjective(x)} className="rounded-sm border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground">{x}</button>
            ))}
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="block text-sm">
              <span className="mono-label">source material or link (optional)</span>
              <textarea value={source} onChange={(e) => setSource(e.target.value)} rows={2} placeholder="Paste text, data or a URL" className="mt-1 w-full rounded-sm border border-border bg-void p-2 text-sm" />
            </label>
            <label className="block text-sm">
              <span className="mono-label">output (optional)</span>
              <input value={output} onChange={(e) => setOutput(e.target.value)} placeholder="e.g. one-page report, table, bullet list" className="mt-1 w-full rounded-sm border border-border bg-void p-2 text-sm" />
            </label>
          </div>
          <button onClick={() => setShowAdv((v) => !v)} className="mt-3 mono-label hover:text-foreground">{showAdv ? "− advanced" : "+ advanced"}</button>
          {showAdv && (
            <div className="mt-2 grid gap-3 md:grid-cols-2">
              <label className="block text-sm"><span className="mono-label">budget (USD, soft)</span>
                <input value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="e.g. 0.50" className="mt-1 w-full rounded-sm border border-border bg-void p-2 text-sm" /></label>
              <label className="block text-sm"><span className="mono-label">constraints</span>
                <input value={constraints} onChange={(e) => setConstraints(e.target.value)} placeholder="e.g. cite sources, under 500 words" className="mt-1 w-full rounded-sm border border-border bg-void p-2 text-sm" /></label>
              <p className="text-xs text-muted-foreground md:col-span-2">Model choice follows your plan's routing rules. Change it on the Models page.</p>
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button onClick={() => doPlan()} disabled={stage === "planning"} className="rounded-sm bg-runtime px-5 py-2.5 font-mono text-[11px] tracking-[0.16em] text-primary-foreground uppercase disabled:opacity-60">
              {stage === "planning" ? "Planning…" : "Plan this work"}
            </button>
            <button onClick={sample} disabled={stage === "planning"} className="text-sm text-muted-foreground underline hover:text-foreground">or try a sample: analyse a customer dataset</button>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="mono-label">your objective</div>
              <p className="mt-1 text-lg">{objective}</p>
            </div>
            <button onClick={reset} className="mono-label hover:text-foreground">new objective</button>
          </div>

          <div className="mt-5 mono-label text-runtime">gateway's plan</div>
          <ol className="mt-2 space-y-2">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3 border border-border p-2.5">
                <span className="font-mono text-sm text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                <div className="min-w-0 flex-1">
                  {stage === "plan" ? (
                    <>
                      <input value={s.title} onChange={(e) => edit(i, { title: e.target.value })} className="w-full bg-transparent text-sm font-medium outline-none" />
                      <input value={s.detail} onChange={(e) => edit(i, { detail: e.target.value })} className="w-full bg-transparent text-xs text-muted-foreground outline-none" />
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-medium">{s.title}</div>
                      <div className="text-xs text-muted-foreground">{s.detail}</div>
                    </>
                  )}
                </div>
                {stage === "plan" ? (
                  <div className="flex shrink-0 items-start gap-1 font-mono text-xs text-muted-foreground">
                    <button aria-label="Move up" onClick={() => move(i, -1)} className="px-1 hover:text-foreground">↑</button>
                    <button aria-label="Move down" onClick={() => move(i, 1)} className="px-1 hover:text-foreground">↓</button>
                    <button aria-label="Remove step" onClick={() => setSteps((x) => x.filter((_, k) => k !== i))} disabled={steps.length <= 1} className="px-1 hover:text-blocked">×</button>
                  </div>
                ) : stage === "running" ? (
                  <StatusCapsule tone="runtime" pulse>running</StatusCapsule>
                ) : (
                  <StatusCapsule tone={result?.ok ? "verified" : "blocked"}>{result?.ok ? "done" : "failed"}</StatusCapsule>
                )}
              </li>
            ))}
          </ol>
          {stage === "plan" && (
            <button onClick={() => setSteps((s) => [...s, { title: "New step", detail: "" }])} disabled={steps.length >= 12} className="mt-2 mono-label hover:text-foreground">+ add step</button>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div className="text-sm text-muted-foreground">
              Estimated: ~{Math.max(1, Math.round((est?.seconds ?? 30) / 60))} min · ~${(est?.cost_usd ?? 0).toFixed(3)}
              {overBudget ? <span className="ml-2 text-attention">above your ${budget} budget</span> : null}
            </div>
            {stage === "plan" && (
              <div className="flex flex-wrap items-center gap-2">
                <input value={output} onChange={(e) => setOutput(e.target.value)} placeholder="Output requirements" className="rounded-sm border border-border bg-void px-2 py-1.5 text-sm" />
                <button onClick={doRun} className="rounded-sm bg-runtime px-5 py-2 font-mono text-[11px] tracking-[0.16em] text-primary-foreground uppercase">Run</button>
              </div>
            )}
            {stage === "running" && <span className="mono-label text-runtime">Gateway is working on it…</span>}
          </div>

          {stage === "result" && result && (
            <div className="mt-6">
              <div className="mono-label text-verified">result</div>
              {result.ok ? (
                <div className="mt-2 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-sm border border-border bg-void p-4 text-sm leading-relaxed">{result.text || "The run finished without text output."}</div>
              ) : (
                <p className="mt-2 text-sm text-blocked">{result.error ?? "The run failed."}</p>
              )}
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <span>Cost <span className="font-mono">${Number(result.cost_usd).toFixed(4)}</span></span>
                <span>Time <span className="font-mono">{result.latency_ms ? `${(result.latency_ms / 1000).toFixed(1)}s` : "—"}</span></span>
                <button onClick={() => setShowTech((v) => !v)} className="mono-label hover:text-foreground">{showTech ? "hide" : "show"} technical details</button>
              </div>
              {showTech && (
                <div className="mt-2 font-mono text-xs text-muted-foreground">
                  model {result.model ?? "—"} · {result.tokens.toLocaleString()} tokens{result.cache_hit ? " · served from cache" : ""}
                  {result.taskId ? <> · <Link to="/app/runs/$id" params={{ id: result.taskId }} className="text-runtime hover:underline">open run record →</Link></> : null}
                </div>
              )}
              <p className="mt-3 border-l-2 border-improve pl-3 text-sm">
                <span className="mono-label text-improve">insight </span>
                {insight(result, est)}
              </p>
              <div className="mt-4 flex gap-3">
                <button onClick={() => setStage("plan")} className="rounded-sm border border-border px-3 py-1.5 text-sm">Edit plan & run again</button>
                <Link to="/app/history" className="rounded-sm border border-border px-3 py-1.5 text-sm">View history</Link>
                {id ? <button onClick={saveAsPlaybook} className="rounded-sm border border-runtime/60 px-3 py-1.5 text-sm text-runtime">Save as playbook</button> : null}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// Deterministic, rule-based insight (same spirit as the Economics waste rules).
function insight(r: Result, est: Estimate | null) {
  if (!r.ok) return "Failed runs still show up in Cost & waste, so you can see what they cost.";
  if (r.cache_hit) return "Served from cache at no model cost. Repeating this exact work stays free while the cache lasts.";
  if (est && r.cost_usd > est.cost_usd * 1.5) return `This cost ${(r.cost_usd / Math.max(est.cost_usd, 0.0001)).toFixed(1)}× the estimate. Shorter source material or fewer steps would bring it down.`;
  if (r.tokens > 8000) return "Large context. Trimming the source material to what matters would cut cost on reruns.";
  return "Ran within the estimate. If you'll repeat this work, turning on caching makes identical reruns free.";
}
