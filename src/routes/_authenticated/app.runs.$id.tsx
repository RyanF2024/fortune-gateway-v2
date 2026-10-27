import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { fmtMs, fmtUsd, runTone } from "@/lib/runtime-queries";
import { RunFeedback } from "@/components/gateway/RunFeedback";
import { OutcomePanel } from "@/components/gateway/OutcomePanel";
import { assessTrace, safePayload, TRACE_EVENT_LIMIT } from "@/lib/trace/assess";
import { FabricAttemptEvidence } from "@/components/gateway/FabricAttemptEvidence";
import { RunExperiencePanel } from "@/components/gateway/ExperienceView";
import { DecisionEvidencePanel } from "@/components/gateway/DecisionEvidencePanel";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/app/runs/$id")({
  staticData: { sitemap: false },
  head: () => ({
    meta: pageMeta({ title: "Run detail — FORTUNE//GATEWAY", description: "Canonical run trace, attempt certainty, spending exposure and outcome evidence.", noindex: true }),
  }),
  component: RunDetail,
});

type Msg = { role?: string; content?: string };

function RunDetail() {
  const { id } = Route.useParams();
  const run = useQuery({
    queryKey: ["run", id],
    refetchInterval: (q) => (q.state.data?.task && ["COMPLETED", "FAILED", "TIMEOUT", "CANCELLED"].includes(q.state.data.task.status) ? false : 3000),
    queryFn: async () => {
      const [t, e, ev, rd] = await Promise.all([
        supabase.from("ai_tasks").select("*, applications(name), agents(name), models:selected_model_id(name, model_identifier), providers:selected_provider_id(name)").eq("id", id).maybeSingle(),
        supabase.from("ai_executions").select("*, models:model_id(model_identifier), providers:provider_id(name)").eq("task_id", id).order("attempt_number"),
        supabase.from("execution_events").select("id, sequence_number, event_type, execution_id, producer, payload, created_at").eq("task_id", id).order("sequence_number").limit(TRACE_EVENT_LIMIT + 1),
        supabase.from("routing_decisions").select("*").eq("task_id", id).maybeSingle(),
      ]);
      const errors = [t, e, ev, rd].filter((r) => r.error).map((r) => r.error!.message);
      const events = (ev.data ?? []) as any[];
      return { task: t.data as any, execs: (e.data ?? []) as any[], events: events.slice(0, TRACE_EVENT_LIMIT), truncated: events.length > TRACE_EVENT_LIMIT, routing: rd.data, errors };
    },
  });

  const t = run.data?.task;
  return (
    <AppShell live title="Run detail" subtitle={t ? `trace ${t.trace_id}` : "Loading…"}>
      <Link to="/app/runtime" className="mono-label hover:text-foreground">← all runs</Link>
      {run.isLoading ? null : !t ? <p className="mt-4 text-sm text-muted-foreground">Run not found, or you don't have access to it.</p> : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {[
              ["status", <StatusCapsule key="s" tone={runTone(t.status)}>{t.status}</StatusCapsule>],
              ["application", t.applications?.name ?? "—"],
              ["model", t.models?.model_identifier ?? t.requested_model ?? "—"],
              ["latency", fmtMs(t.latency_ms)],
              ["tokens", `${t.input_tokens} in / ${t.output_tokens} out`],
              ["cost", fmtUsd(Number(t.cost_amount))],
            ].map(([k, v]) => (
              <div key={k as string} className="panel p-3"><div className="mono-label">{k}</div><div className="mt-1 font-mono text-sm">{v}</div></div>
            ))}
          </div>
          {t.error_code && <p className="mt-3 font-mono text-xs text-blocked">{t.error_code}: {t.error_message}</p>}

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Panel title="Input">
              <div className="space-y-2">{((t.input_snapshot as Msg[]) ?? []).map((m, i) => (
                <div key={i}><div className="mono-label">{m.role}</div><pre className="whitespace-pre-wrap font-mono text-xs">{m.content}</pre></div>
              ))}</div>
            </Panel>
            <Panel title="Output">
              {t.output ? ((t.output as Msg[]).map((m, i) => <pre key={i} className="whitespace-pre-wrap font-mono text-xs">{m.content}</pre>)) : <p className="text-sm text-muted-foreground">No output.</p>}
            </Panel>
          </div>

          <Panel className="mt-6" title="Routing">
            {run.data?.routing ? (
              <p className="font-mono text-xs"><span className="text-runtime">{run.data.routing.rule}</span> · {run.data.routing.reason}</p>
            ) : <p className="text-sm text-muted-foreground">No routing decision recorded.</p>}
          </Panel>

          <Panel className="mt-6" title={`Attempts (${run.data?.execs.length ?? 0})`} bodyClassName="p-0 sm:p-0">
            <DataTable
              columns={["#", "provider", "model", "status", "latency", "tokens", "cost", "finish"]}
              rows={(run.data?.execs ?? []).map((e) => [e.attempt_number, e.providers?.name ?? "—", e.models?.model_identifier ?? "—",
                <StatusCapsule key="s" tone={runTone(e.status)}>{e.error_code ?? e.status}</StatusCapsule>, fmtMs(e.latency_ms), e.total_tokens, fmtUsd(Number(e.actual_cost)), e.finish_reason ?? "—"])}
            />
          </Panel>

          <FabricAttemptEvidence attempts={run.data?.execs ?? []} />
          <Panel className="mt-6" title="Evidence check">
            {run.data!.errors.length > 0 && <p className="mb-2 font-mono text-xs text-blocked">Some records could not be loaded — treat this check as incomplete.</p>}
            <ul className="space-y-1.5">
              {assessTrace(t, run.data!.execs, run.data!.events, { truncated: run.data!.truncated || run.data!.errors.length > 0, routing: !!run.data!.routing }).map((s) => (
                <li key={s.key} className="grid grid-cols-[8rem_11rem_1fr] gap-2 font-mono text-[11px]">
                  <span>{s.label}</span>
                  <StatusCapsule tone={s.state === "VERIFIED" ? "verified" : s.state === "CONDITIONAL" ? "attention" : "blocked"}>{s.state.replace("_", " ")}</StatusCapsule>
                  <span className="text-muted-foreground">{s.note}</span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel className="mt-6" title="Event timeline">
            <ol className="space-y-1.5">
              {(run.data?.events ?? []).map((ev) => (
                <li key={ev.id} className="grid grid-cols-[3rem_7rem_12rem_1fr] gap-2 font-mono text-[11px]">
                  <span className="text-muted-foreground">#{ev.sequence_number}</span>
                  <span className="text-muted-foreground">{new Date(ev.created_at).toLocaleTimeString()}</span>
                  <span className="text-runtime">{ev.event_type}</span>
                  <span className="truncate text-muted-foreground">{ev.producer ?? "legacy"} · {JSON.stringify(safePayload(ev.payload))}</span>
                </li>
              ))}
            </ol>
            {run.data?.truncated && <p className="mt-2 text-xs text-muted-foreground">Showing the first {TRACE_EVENT_LIMIT} records.</p>}
          </Panel>
          <OutcomePanel taskId={t.id} />
          <RunExperiencePanel taskId={t.id} />
          <DecisionEvidencePanel taskId={t.id} />
          <RunFeedback task={t} />
        </>
      )}
    </AppShell>
  );
}
