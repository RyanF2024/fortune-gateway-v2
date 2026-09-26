import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { statusTone } from "@/lib/deployment-status";

export const Route = createFileRoute("/_authenticated/app/deployments/")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Deployments — FORTUNE//GATEWAY" },
      { name: "description", content: "Every deployment with its organisation, provider, gateway and status." },
      { property: "og:title", content: "Deployments — FORTUNE//GATEWAY" },
      { property: "og:description", content: "See all your deployed gateway setups." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DeploymentsList,
});

type Row = {
  id: string;
  status: string;
  rollout: string;
  canary_percent: number;
  run_count: number;
  last_run_at: string;
  organisations: { name: string; environment: string } | null;
  providers: { provider: string } | null;
  gateways: { name: string } | null;
};

function DeploymentsList() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase
      .from("deployments")
      .select("id,status,rollout,canary_percent,run_count,last_run_at,organisations(name,environment),providers(provider),gateways(name)")
      .order("last_run_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) setError(error.message);
        setRows((data as Row[] | null) ?? []);
      });
  }, []);

  return (
    <AppShell live title="Deployments" subtitle="Your deployed setups. Open one to see its dashboard.">
      {error && <p className="mb-4 text-sm text-blocked">{error}</p>}
      {rows === null ? (
        <p className="mono-label">loading deployments…</p>
      ) : rows.length === 0 ? (
        <Panel>
          <p className="text-sm text-muted-foreground">No deployments yet.</p>
          <Link to="/app/deploy" className="mt-4 inline-block rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            Open Deployment wizard
          </Link>
        </Panel>
      ) : (
        <Panel>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  {["Organisation", "Provider", "Gateway", "Rollout", "Runs", "Last run", "Status"].map((h) => (
                    <th key={h} className="mono-label px-3 py-2 font-normal">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-border/60 hover:bg-primary/5">
                    <td className="px-3 py-3">
                      <Link to="/app/deployments/$id" params={{ id: r.id }} className="font-medium text-foreground hover:text-primary">
                        {r.organisations?.name ?? "—"}
                      </Link>
                      <span className="mono-label ml-2">{r.organisations?.environment}</span>
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">{r.providers?.provider ?? "—"}</td>
                    <td className="px-3 py-3 text-foreground">{r.gateways?.name ?? "—"}</td>
                    <td className="px-3 py-3 text-muted-foreground">{r.rollout === "canary" ? `canary ${r.canary_percent}%` : "full"}</td>
                    <td className="px-3 py-3 font-mono text-muted-foreground">{r.run_count}</td>
                    <td className="px-3 py-3 text-muted-foreground">{new Date(r.last_run_at).toLocaleString()}</td>
                    <td className="px-3 py-3">
                      <Link to="/app/deployments/$id" params={{ id: r.id }}>
                        <StatusCapsule tone={statusTone(r.status)}>{r.status}</StatusCapsule>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </AppShell>
  );
}
