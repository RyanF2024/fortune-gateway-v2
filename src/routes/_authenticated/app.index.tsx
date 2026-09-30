import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { usePlaybookList } from "@/lib/playbooks/queries";
import { AppShell } from "@/components/gateway/AppShell";
import { AlertsPanel } from "@/components/gateway/AlertsPanel";
import { WelcomePanel } from "@/components/gateway/WelcomePanel";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { Workspace } from "@/components/work/Workspace";
import { useCurrentOrg } from "@/lib/registry";
import { fmtMs, fmtPct, fmtUsd, runTone, since, summarize, useRuns } from "@/lib/runtime-queries";

export const Route = createFileRoute("/_authenticated/app/")({
  staticData: { sitemap: false },
  validateSearch: z.object({ objective: z.string().uuid().optional() }),
  head: () => ({
    meta: [
      { title: "Workspace — FORTUNE//GATEWAY" },
      { name: "description", content: "Describe the work you need done. Gateway plans it, runs it and shows what it cost." },
      { property: "og:title", content: "Workspace — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Objective → plan → run → result → insight." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Home,
});

function Home() {
  const { orgId } = useCurrentOrg();
  const { objective } = Route.useSearch();
  const runs = useRuns(orgId, 200);
  const all = runs.data ?? [];
  const s = summarize(since(all, 24));
  return (
    <AppShell title="Workspace" subtitle="Turn AI intent into efficient execution." live>
      {orgId ? <Workspace key={objective ?? "new"} orgId={orgId} objectiveId={objective} /> : <p className="text-sm text-muted-foreground">Loading your organisation…</p>}

      <div className="mt-6 mb-2 mono-label">last 24 hours</div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="runs" value={String(s.total)} note={`${s.failed} failed`} />
        <Metric label="success rate" value={fmtPct(s.successRate)} tone="verified" />
        <Metric label="typical time" value={fmtMs(s.p50)} note={`slowest ${fmtMs(s.p95)}`} tone="inference" />
        <Metric label="cost" value={fmtUsd(s.cost)} tone="improve" />
      </div>
      <HomePlaybooks orgId={orgId} />
      <AlertsPanel orgId={orgId} className="mt-6" />
      <div className="mt-6"><WelcomePanel /></div>

      <Panel title="Recent runs" bodyClassName="p-0 sm:p-0" className="mt-6">
        {all.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No runs yet. Plan your first piece of work above.</p> : (
          <DataTable
            columns={["run", "application", "model", "time", "cost", "status"]}
            rows={all.slice(0, 8).map((r) => [
              <Link key="l" to="/app/runs/$id" params={{ id: r.id }} className="text-runtime hover:underline">{r.trace_id.slice(0, 14)}</Link>,
              r.applications?.name ?? "—",
              r.models?.model_identifier ?? r.requested_model ?? "—",
              fmtMs(r.latency_ms),
              fmtUsd(Number(r.cost_amount)),
              <StatusCapsule key="s" tone={runTone(r.status)}>{r.error_code ?? r.status}</StatusCapsule>,
            ])}
          />
        )}
      </Panel>
    </AppShell>
  );
}

function HomePlaybooks({ orgId }: { orgId: string | null | undefined }) {
  const q = usePlaybookList(orgId);
  const list = (q.data ?? []).filter((p) => p.status === "PUBLISHED").slice(0, 4);
  if (!list.length) return null;
  return (
    <div className="mt-6">
      <div className="mb-2 flex items-center justify-between"><span className="mono-label">run a playbook</span><Link to="/app/playbooks" className="mono-label hover:text-foreground">all playbooks →</Link></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {list.map((p) => (
          <Link key={p.id} to="/app/playbooks/$id" params={{ id: p.id }} search={{ tab: "run" }} className="panel block p-4 hover:border-runtime/60">
            <div className="font-medium">{p.name}</div>
            <div className="mt-1 font-mono text-xs text-muted-foreground">v{p.currentVersion} · {p.runs} runs</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
