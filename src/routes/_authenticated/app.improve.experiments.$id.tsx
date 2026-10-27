import { createFileRoute, Link } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/gateway/AppShell";
import { Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { btnGhost, btnPrimary } from "@/lib/registry";
import { runExperimentStep, saveCandidateAsVersion } from "@/lib/improve.functions";
import { agreement } from "@/lib/improve/screen";
import { AcceptancePanel } from "@/components/gateway/ImproveAcceptance";
import { ReplayRecommendation } from "@/components/gateway/ReplayRecommendation";
import { ReplayFulfilmentReview } from "@/components/gateway/ReplayFulfilmentReview";
import { fmtUsd } from "@/lib/runtime-queries";

export const Route = createFileRoute("/_authenticated/app/improve/experiments/$id")({
  staticData: { sitemap: false },
  head: () => ({
    meta: pageMeta({ title: "Replay test — FORTUNE//GATEWAY", description: "Side-by-side replay of past runs on the current agent version and a proposed change.", ogDescription: "Measure a proposed change's cost, speed and answers before it goes anywhere near production.", noindex: true }),
  }),
  component: Experiment,
});

type Run = { source_task_id: string; arm: string; status: string; output: string | null; input_tokens: number; output_tokens: number; cost_usd: number; latency_ms: number | null; model_identifier: string; reasoning_effort: string; error_code: string | null };

function Experiment() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const step = useServerFn(runExperimentStep), save = useServerFn(saveCandidateAsVersion);
  const [auto, setAuto] = useState(false);
  const running = useRef(false);
  const q = useQuery({
    queryKey: ["experiment", id],
    queryFn: async () => {
      const { data: ex } = await supabase.from("replay_experiments").select("*").eq("id", id).maybeSingle();
      if (!ex) return null;
      const [c, r, src, role] = await Promise.all([
        supabase.from("improvement_candidates").select("*").eq("id", ex.candidate_id).single(),
        supabase.from("replay_runs").select("*").eq("experiment_id", id),
        supabase.from("ai_tasks").select("id, output").in("id", ex.source_task_ids),
        supabase.rpc("has_org_role", { _org: ex.organization_id, _min: "ADMIN" }),
      ]);
      return { ex, cand: c.data as any, runs: (r.data ?? []) as Run[], src: src.data ?? [], isAdmin: !!role.data };
    },
  });
  const d = q.data;

  useEffect(() => {
    if (!auto || !d || d.ex.status !== "RUNNING" || running.current) return;
    running.current = true;
    step({ data: { experimentId: id } })
      .then((r) => { if (r.status !== "RUNNING") setAuto(false); })
      .catch((e) => { toast.error((e as Error).message); setAuto(false); })
      .finally(() => { running.current = false; qc.invalidateQueries({ queryKey: ["experiment", id] }); });
  }, [auto, d, id, step, qc]);

  if (q.isLoading) return <AppShell live title="Replay test"><p className="text-sm text-muted-foreground">Loading…</p></AppShell>;
  if (!d) return <AppShell live title="Replay test"><p className="text-sm text-muted-foreground">Test not found, or you don't have access.</p></AppShell>;

  const arm = (a: string) => d.runs.filter((r) => r.arm === a);
  const agg = (rs: Run[]) => {
    const ok = rs.filter((r) => r.status === "COMPLETED");
    return { n: rs.length, fail: rs.length - ok.length, cost: rs.reduce((s, r) => s + Number(r.cost_usd), 0) / Math.max(1, rs.length), lat: ok.reduce((s, r) => s + (r.latency_ms ?? 0), 0) / Math.max(1, ok.length), out: ok.reduce((s, r) => s + r.output_tokens, 0) / Math.max(1, ok.length) };
  };
  const b = agg(arm("BASELINE")), c = agg(arm("CANDIDATE"));
  const pct = (x: number, y: number) => (x ? `${y >= x ? "+" : ""}${Math.round(((y - x) / x) * 100)}%` : "—");
  const origOut = (tid: string) => { const o = d.src.find((s) => s.id === tid)?.output as any; return Array.isArray(o) ? o.map((m: any) => m.content ?? "").join("\n") : ""; };
  const pairs = d.ex.source_task_ids.map((tid: string) => ({ tid, b: d.runs.find((r) => r.source_task_id === tid && r.arm === "BASELINE"), c: d.runs.find((r) => r.source_task_id === tid && r.arm === "CANDIDATE") })).filter((p: any) => p.b || p.c);
  const agr = pairs.filter((p: any) => p.b?.output && p.c?.output).map((p: any) => agreement(p.b.output, p.c.output));
  const avgAgr = agr.length ? agr.reduce((s: number, x: number) => s + x, 0) / agr.length : null;
  const total = d.ex.source_task_ids.length;

  const doSave = async () => {
    try { await save({ data: { candidateId: d.cand.id } }); toast.success("Saved as a draft version on the agent. Making it live is a separate admin step."); qc.invalidateQueries(); }
    catch (e) { toast.error((e as Error).message); }
  };

  return (
    <AppShell live title="Replay test" subtitle={d.cand?.title}>
      <Link to="/app/improve" className="mono-label hover:text-foreground">← Improve</Link>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <StatusCapsule tone={d.ex.status === "COMPLETED" ? "verified" : d.ex.status === "RUNNING" ? "runtime" : "attention"}>{d.ex.status.replace(/_/g, " ")}</StatusCapsule>
        <span className="mono-label">{d.ex.cursor}/{total} past runs replayed · spent ${Number(d.ex.spent_usd).toFixed(4)} of ${Number(d.ex.cost_cap_usd).toFixed(2)} cap</span>
        {d.cand?.origin === "AI" && <StatusCapsule tone="attention">PROPOSED BY AI</StatusCapsule>}
        {d.ex.status === "RUNNING" && d.isAdmin && <button className={btnPrimary} disabled={auto} onClick={() => setAuto(true)}>{auto ? "Running…" : d.ex.cursor ? "Continue test" : "Start test"}</button>}
        {auto && <button className={btnGhost} onClick={() => setAuto(false)}>Pause</button>}
        {d.cand?.status === "ACCEPTED" && <button className={btnGhost} onClick={doSave}>Save as draft version</button>}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="cost per run" value={`${fmtUsd(b.cost)} → ${fmtUsd(c.cost)}`} note={pct(b.cost, c.cost)} tone="runtime" />
        <Metric label="avg speed" value={`${Math.round(b.lat)} → ${Math.round(c.lat)}ms`} note={pct(b.lat, c.lat)} tone="runtime" />
        <Metric label="answer length" value={`${Math.round(b.out)} → ${Math.round(c.out)} tok`} note={pct(b.out, c.out)} tone="improve" />
        <Metric label="failures · agreement" value={`${b.fail} → ${c.fail}`} note={avgAgr == null ? "agreement —" : `${Math.round(avgAgr * 100)}% word overlap with current answers`} tone={c.fail > b.fail ? "blocked" : "verified"} />
      </div>
      {total > 0 && d.ex.cursor > 0 && (
        <p className="mt-3 text-sm">
          Projected at your recent volume: the candidate would {c.cost <= b.cost ? "save" : "add"} <b>{fmtUsd(Math.abs(b.cost - c.cost) * 1000)}</b> per 1,000 runs and be {c.lat <= b.lat ? "faster" : "slower"} by {Math.abs(Math.round(c.lat - b.lat))}ms per answer.
          <span className="text-muted-foreground"> This is a measurement, not an approval — score it against the acceptance rules below.</span>
        </p>
      )}

      {d.cand && <AcceptancePanel experimentId={id} candidateId={d.cand.id} agentId={d.ex.agent_id} orgId={d.ex.organization_id} finished={d.ex.status !== "RUNNING"} isAdmin={d.isAdmin} />}

      <ReplayFulfilmentReview experimentId={id} />
      <ReplayRecommendation experimentId={id} />
      <Panel title="Answers side by side" className="mt-6">
        {pairs.length === 0 ? <p className="text-sm text-muted-foreground">No runs replayed yet. {d.isAdmin ? "Press Start test." : "An admin needs to start the test."}</p> : (
          <div className="space-y-4">
            {pairs.map((p: any) => (
              <div key={p.tid} className="border-b border-border pb-3">
                <Link to="/app/runs/$id" params={{ id: p.tid }} className="font-mono text-[11px] text-runtime hover:underline">original run {p.tid.slice(0, 8)}</Link>
                <div className="mt-1 grid gap-3 lg:grid-cols-3">
                  <Col title="original production answer" text={origOut(p.tid)} />
                  <Col title={`current · ${p.b?.model_identifier ?? ""} ${p.b?.reasoning_effort ?? ""}`} run={p.b} />
                  <Col title={`candidate · ${p.c?.model_identifier ?? ""} ${p.c?.reasoning_effort ?? ""}`} run={p.c} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </AppShell>
  );
}

function Col({ title, text, run }: { title: string; text?: string; run?: Run }) {
  return (
    <div>
      <div className="mono-label">{title}</div>
      {run && <div className="font-mono text-[10px] text-muted-foreground">{run.status === "COMPLETED" ? `${fmtUsd(Number(run.cost_usd))} · ${run.latency_ms}ms · ${run.output_tokens} tok` : run.error_code}</div>}
      <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[11px]">{text ?? run?.output ?? "—"}</pre>
    </div>
  );
}
