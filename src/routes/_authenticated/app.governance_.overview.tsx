import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { Button } from "@/components/ui/button";
import { getGovernanceOverview } from "@/lib/governance/governance.functions";
import { useCurrentOrg } from "@/lib/registry";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/app/governance_/overview")({
  staticData: { sitemap: false },
  head: () => ({ meta: pageMeta({ title: "Governance overview — FORTUNE//GATEWAY", description: "Pending approvals, failed runs, failed assurance checks and recent rule changes, from recorded evidence.", noindex: true }) }),
  component: Overview,
});

const when = (s: string) => new Date(s).toLocaleString();
const Empty = ({ children }: { children: React.ReactNode }) => <p className="p-4 text-sm text-muted-foreground">{children}</p>;

function Overview() {
  const { orgId } = useCurrentOrg();
  const fn = useServerFn(getGovernanceOverview);
  const q = useQuery({ queryKey: ["governance", "overview", orgId], enabled: !!orgId, queryFn: () => fn({ data: { orgId: orgId! } }) });
  const d = q.data;
  const n = (p?: { state: string; count: number | null }) => (!p ? "…" : p.state !== "OK" ? "Unavailable" : String(p.count));
  return (
    <AppShell live title="Governance overview" subtitle="What needs attention, from recorded evidence only. Nothing here approves or blocks anything.">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}><RefreshCw className={q.isFetching ? "animate-spin" : ""} aria-hidden /> Refresh</Button>
        <span className="text-xs text-muted-foreground" aria-live="polite">{d ? `Checked ${when(d.generatedAt)}` : q.isError ? "Couldn't load the overview." : "Loading…"}</span>
        <Link to="/app/governance/permitted-runs" className="ml-auto text-xs underline underline-offset-4">Runs under an ACCEPT permit →</Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Metric label="Approvals waiting" value={n(d?.pending)} tone="attention" />
        <Metric label="Failed runs (7 days)" value={n(d?.failedRuns)} tone="blocked" />
        <Metric label="Failed ASSURE checks (7 days)" value={n(d?.assureFailures)} tone="blocked" />
      </div>

      <Panel title="Rule changes that affect open work (automatic, last 30 days)" className="mt-6" bodyClassName="p-0">
        {!d ? <Empty>Loading…</Empty> : d.alerts.state === "ADMIN_ONLY" ? <Empty>Only admins can see rule-change alerts.</Empty> : d.alerts.state !== "OK" ? <Empty>Couldn't read alerts.</Empty> : !d.alerts.rows.length ? <Empty>No rule change has touched a waiting approval or a failed run.</Empty> :
          <DataTable columns={["when", "rule", "change", "version", "affected"]} rows={d.alerts.rows.map((a) => [when(a.at), a.kind, a.action,
            a.fromVersion !== null || a.toVersion !== null ? `${a.fromVersion ?? "—"} → ${a.toVersion ?? "—"}` : "not recorded",
            <span key={a.id} className="flex flex-wrap gap-2">
              {a.pendingIds.length > 0 && <StatusCapsule tone="attention">{a.pendingIds.length} waiting approval{a.pendingIds.length > 1 ? "s" : ""}</StatusCapsule>}
              {a.failedIds.length > 0 && <StatusCapsule tone="blocked">{a.failedIds.length} failed run{a.failedIds.length > 1 ? "s" : ""}</StatusCapsule>}
              {a.pendingIds.slice(0, 3).map((id) => <Link key={id} to="/app/accept/requests/$id" params={{ id }} className="text-xs underline">request</Link>)}
              {a.failedIds.slice(0, 3).map((id) => <Link key={id} to="/app/runs/$id" params={{ id }} className="text-xs underline">run</Link>)}
            </span>])} />}
      </Panel>

      <Panel title="Pending approvals" className="mt-6" bodyClassName="p-0">
        {!d ? <Empty>Loading…</Empty> : d.pending.state !== "OK" ? <Empty>Couldn't read approval requests.</Empty> : !d.pending.rows.length ? <Empty>No ACCEPT requests are waiting.</Empty> :
          <DataTable columns={["submitted", "change", "risk", "traffic", "status"]} rows={d.pending.rows.map((r: any) => [
            <Link key={r.id} to="/app/accept/requests/$id" params={{ id: r.id }} className="underline underline-offset-4">{when(r.created_at)}</Link>, r.change_class, r.risk_class, `${r.requested_traffic_percent}%`, <StatusCapsule tone="attention">{r.status}</StatusCapsule>])} />}
      </Panel>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Failed runs (last 7 days)" bodyClassName="p-0">
          {!d ? <Empty>Loading…</Empty> : d.failedRuns.state !== "OK" ? <Empty>Couldn't read runs.</Empty> : !d.failedRuns.rows.length ? <Empty>No failed or timed-out runs in the last 7 days.</Empty> :
            <DataTable columns={["when", "status", "error"]} rows={d.failedRuns.rows.map((r: any) => [
              <Link key={r.id} to="/app/runs/$id" params={{ id: r.id }} className="underline underline-offset-4">{when(r.created_at)}</Link>, <StatusCapsule tone="blocked">{r.status}</StatusCapsule>, r.error_code ?? "—"])} />}
        </Panel>
        <Panel title="Failed ASSURE checks (last 7 days)" bodyClassName="p-0">
          {!d ? <Empty>Loading…</Empty> : d.assureFailures.state !== "OK" ? <Empty>Couldn't read assurance decisions.</Empty> : !d.assureFailures.rows.length ? <Empty>No rejected or blocked ASSURE checks in the last 7 days.</Empty> :
            <DataTable columns={["when", "verdict", "reason"]} rows={d.assureFailures.rows.map((r: any) => [when(r.created_at), <StatusCapsule tone="blocked">{r.verdict}</StatusCapsule>, r.reason])} />}
        </Panel>
      </div>

      <Panel title="Rule changes (last 30 days)" className="mt-6" bodyClassName="p-0">
        {!d ? <Empty>Loading…</Empty> : d.ruleChanges.state === "ADMIN_ONLY" ? <Empty>Only admins can see the rule change history.</Empty> : d.ruleChanges.state !== "OK" ? <Empty>Couldn't read the audit trail.</Empty> : !d.ruleChanges.rows.length ? <Empty>No execution, ACCEPT, ASSURE or context rule changes in the last 30 days.</Empty> :
          <DataTable columns={["when", "rule", "change", "version", "now"]} rows={d.ruleChanges.rows.map((r) => [when(r.at), r.kind, r.action,
            r.fromVersion !== null || r.toVersion !== null ? `${r.fromVersion ?? "—"} → ${r.toVersion ?? "—"}` : "not recorded", r.status ?? "—"])} />}
      </Panel>
    </AppShell>
  );
}
