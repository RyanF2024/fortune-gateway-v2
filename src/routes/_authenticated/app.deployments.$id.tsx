import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { statusTone } from "@/lib/deployment-status";

export const Route = createFileRoute("/_authenticated/app/deployments/$id")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Deployment dashboard — FORTUNE//GATEWAY" },
      { name: "description", content: "Settings, logs, metrics and reruns for a single deployment." },
      { property: "og:title", content: "Deployment dashboard — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Manage one deployment: settings, logs, metrics and reruns." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DeploymentDashboard,
});

type Dep = {
  id: string;
  status: string;
  rollout: string;
  canary_percent: number;
  eval_gate: boolean;
  run_count: number;
  last_run_at: string;
  created_at: string;
  organisations: { name: string; environment: string; region: string } | null;
  providers: { provider: string; key_ref: string } | null;
  gateways: { name: string; strategy: string; budget_cap: number; max_cost_per_request: number } | null;
};
type Ev = { id: string; level: string; message: string; created_at: string };

function DeploymentDashboard() {
  const { id } = Route.useParams();
  const [dep, setDep] = useState<Dep | null | undefined>(undefined);
  const [events, setEvents] = useState<Ev[]>([]);
  const [tab, setTab] = useState<"overview" | "settings" | "logs">("overview");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ rollout: "canary", canary_percent: 5, eval_gate: true });

  const load = useCallback(async () => {
    const [d, e] = await Promise.all([
      supabase
        .from("deployments")
        .select("id,status,rollout,canary_percent,eval_gate,run_count,last_run_at,created_at,organisations(name,environment,region),providers(provider,key_ref),gateways(name,strategy,budget_cap,max_cost_per_request)")
        .eq("id", id)
        .maybeSingle(),
      supabase.from("deployment_events").select("id,level,message,created_at").eq("deployment_id", id).order("created_at", { ascending: false }).limit(200),
    ]);
    if (d.error || e.error) setError((d.error || e.error)!.message);
    const row = d.data as Dep | null;
    setDep(row);
    if (row) setForm({ rollout: row.rollout, canary_percent: row.canary_percent, eval_gate: row.eval_gate });
    setEvents(e.data ?? []);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function rerun() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc("rerun_deployment", { _id: id });
    setBusy(false);
    if (error) return setError(error.message);
    setNotice("Rerun queued.");
    load();
  }

  async function saveSettings() {
    if (!dep) return;
    setBusy(true);
    setError(null);
    const pct = form.rollout === "canary" ? form.canary_percent : 100;
    const { error } = await supabase
      .from("deployments")
      .update({ rollout: form.rollout, canary_percent: pct, eval_gate: form.eval_gate, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (!error) {
      const { data: u } = await supabase.auth.getUser();
      await supabase.from("deployment_events").insert({
        user_id: u.user!.id,
        deployment_id: id,
        level: "info",
        message: `Settings updated: ${form.rollout === "canary" ? `canary ${pct}%` : "full rollout"}, evaluation gate ${form.eval_gate ? "on" : "off"}`,
      });
    }
    setBusy(false);
    if (error) return setError(error.message);
    setNotice("Settings saved. Rerun to apply them.");
    load();
  }

  if (dep === undefined) {
    return (
      <AppShell live title="Deployment">
        <p className="mono-label">loading…</p>
      </AppShell>
    );
  }
  if (dep === null) {
    return (
      <AppShell live title="Deployment not found">
        <Panel>
          <p className="text-sm text-muted-foreground">This deployment doesn't exist or isn't yours.</p>
          <Link to="/app/deployments" className="mt-4 inline-block text-sm text-primary hover:underline">Back to Deployments</Link>
        </Panel>
      </AppShell>
    );
  }

  const errors = events.filter((e) => e.level === "error").length;
  const warnings = events.filter((e) => e.level === "warn").length;
  const ageDays = Math.max(0, Math.floor((Date.now() - new Date(dep.created_at).getTime()) / 86400000));

  return (
    <AppShell live title={dep.gateways?.name ?? "Deployment"} subtitle={`${dep.organisations?.name} · ${dep.providers?.provider} · ${dep.organisations?.environment}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/app/deployments" className="mono-label hover:text-foreground">← deployments</Link>
          <StatusCapsule tone={statusTone(dep.status)} pulse={dep.status === "queued"}>{dep.status}</StatusCapsule>
        </div>
        <button onClick={rerun} disabled={busy} className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
          {busy ? "Working…" : "Rerun deployment"}
        </button>
      </div>

      {notice && <p className="mb-4 text-sm text-verified">{notice}</p>}
      {error && <p className="mb-4 text-sm text-blocked">{error}</p>}

      <div className="mb-4 flex gap-1 border-b border-border">
        {(["overview", "settings", "logs"] as const).map((t) => (
          <button
            key={t}
            onClick={() => { setTab(t); setNotice(null); }}
            className={`px-4 py-2 text-sm capitalize ${tab === t ? "border-b-2 border-primary text-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            {t === "logs" ? `Logs (${events.length})` : t}
          </button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="runs" value={String(dep.run_count)} note={`last ${new Date(dep.last_run_at).toLocaleString()}`} />
            <Metric label="traffic share" value={dep.rollout === "canary" ? `${dep.canary_percent}%` : "100%"} note={dep.rollout === "canary" ? "canary" : "full rollout"} />
            <Metric label="log errors" value={String(errors)} note={`${warnings} warnings`} tone={errors ? "blocked" : "verified"} />
            <Metric label="age" value={`${ageDays}d`} note={`created ${new Date(dep.created_at).toLocaleDateString()}`} />
          </div>
          <Panel>
            <p className="mono-label mb-3">configuration</p>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {[
                ["Organisation", `${dep.organisations?.name} · ${dep.organisations?.region}`],
                ["Provider", `${dep.providers?.provider} · key ${dep.providers?.key_ref}`],
                ["Gateway", `${dep.gateways?.name} · ${dep.gateways?.strategy}`],
                ["Limits", `$${dep.gateways?.max_cost_per_request}/req · $${dep.gateways?.budget_cap}/month`],
                ["Evaluation gate", dep.eval_gate ? "on" : "off"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="mono-label">{k}</dt>
                  <dd className="text-foreground">{v}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <p className="text-xs text-muted-foreground">
            Traffic, latency and cost figures will appear here once live requests are recorded for this gateway.
          </p>
        </div>
      )}

      {tab === "settings" && (
        <Panel>
          <div className="space-y-5">
            <div>
              <p className="mono-label mb-2">rollout</p>
              <div className="flex gap-2">
                {(["canary", "full"] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setForm((f) => ({ ...f, rollout: r }))}
                    className={`rounded-sm border px-3 py-1.5 text-sm ${form.rollout === r ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground"}`}
                  >
                    {r === "canary" ? "Gradual (canary)" : "All at once"}
                  </button>
                ))}
              </div>
            </div>
            {form.rollout === "canary" && (
              <label className="block space-y-1">
                <span className="mono-label">traffic share: {form.canary_percent}%</span>
                <input type="range" min={1} max={100} value={form.canary_percent} onChange={(e) => setForm((f) => ({ ...f, canary_percent: Number(e.target.value) }))} className="w-full accent-primary" />
              </label>
            )}
            <label className="flex items-center gap-3 text-sm text-foreground">
              <input type="checkbox" checked={form.eval_gate} onChange={(e) => setForm((f) => ({ ...f, eval_gate: e.target.checked }))} className="h-4 w-4 accent-primary" />
              Only continue when evaluations pass
            </label>
            <div className="flex justify-end">
              <button onClick={saveSettings} disabled={busy} className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
                Save settings
              </button>
            </div>
          </div>
        </Panel>
      )}

      {tab === "logs" && (
        <Panel>
          {events.length === 0 ? (
            <p className="text-sm text-muted-foreground">No log entries yet.</p>
          ) : (
            <ul className="space-y-1 font-mono text-xs">
              {events.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="shrink-0 text-muted-foreground">{new Date(e.created_at).toLocaleString()}</span>
                  <span className={`w-12 shrink-0 uppercase ${e.level === "error" ? "text-blocked" : e.level === "warn" ? "text-attention" : "text-runtime"}`}>{e.level}</span>
                  <span className="text-foreground">{e.message}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </AppShell>
  );
}
