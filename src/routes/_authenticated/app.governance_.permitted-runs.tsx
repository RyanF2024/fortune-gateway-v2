import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { Button } from "@/components/ui/button";
import { getPermittedRuns } from "@/lib/governance/governance.functions";
import { useCurrentOrg } from "@/lib/registry";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/app/governance_/permitted-runs")({
  staticData: { sitemap: false },
  head: () => ({ meta: pageMeta({ title: "Runs under an ACCEPT permit — FORTUNE//GATEWAY", description: "Runs that were sent under an ACCEPT permit, with the rule versions recorded when they ran.", noindex: true }) }),
  component: PermittedRuns,
});

const STATE = { VALID_AT_RUN: ["Valid at run time", "verified"], INVALID_AT_RUN: ["Not valid at run time", "blocked"], MULTIPLE: ["Several permits", "attention"], UNREADABLE: ["Permit not readable", "attention"] } as const;
const v = (x: number | null) => (x === null ? "not recorded" : `v${x}`);

function PermittedRuns() {
  const { orgId } = useCurrentOrg();
  const fn = useServerFn(getPermittedRuns);
  const q = useQuery({ queryKey: ["governance", "permitted", orgId], enabled: !!orgId, queryFn: () => fn({ data: { orgId: orgId! } }) });
  return (
    <AppShell live title="Runs under an ACCEPT permit" subtitle="Only runs whose attempt recorded a permit. Versions are those recorded at the time, never today's rules.">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}><RefreshCw className={q.isFetching ? "animate-spin" : ""} aria-hidden /> Refresh</Button>
        <span className="text-xs text-muted-foreground" aria-live="polite">{q.data ? `Checked ${new Date(q.data.generatedAt).toLocaleString()} · latest 300 attempts` : q.isError ? "Couldn't load." : "Loading…"}</span>
        <Link to="/app/governance/overview" className="ml-auto text-xs underline underline-offset-4">← Governance overview</Link>
      </div>
      <Panel title="Permitted runs" bodyClassName="p-0">
        {!q.data ? <p className="p-4 text-sm text-muted-foreground">{q.isError ? "Couldn't load." : "Loading…"}</p>
          : q.data.state !== "OK" ? <p className="p-4 text-sm text-muted-foreground">Some records couldn't be read, so nothing is shown rather than a partial list.</p>
          : !q.data.rows.length ? <p className="p-4 text-sm text-muted-foreground">No run has been sent under an ACCEPT permit yet. Runs on the standard managed path don't need one, so they aren't listed.</p>
          : <DataTable columns={["run", "result", "permit", "permit now", "execution rule", "ACCEPT rule"]} rows={q.data.rows.map((r) => [
              <Link key={r.taskId} to="/app/runs/$id" params={{ id: r.taskId }} className="underline underline-offset-4">{new Date(r.at).toLocaleString()}</Link>,
              r.status,
              <StatusCapsule tone={STATE[r.permitState as keyof typeof STATE][1]}>{STATE[r.permitState as keyof typeof STATE][0]}</StatusCapsule>,
              r.permitNow ?? "—",
              <span>{v(r.execPolicy.version)}{r.execPolicy.changedSince ? <span className="text-muted-foreground"> · now v{r.execPolicy.nowVersion}</span> : null}</span>,
              <span>{v(r.acceptPolicy.version)}{r.acceptPolicy.nowStatus && r.acceptPolicy.nowStatus !== "ACTIVE" ? <span className="text-muted-foreground"> · now {r.acceptPolicy.nowStatus.toLowerCase()}</span> : null}</span>,
            ])} />}
      </Panel>
    </AppShell>
  );
}
