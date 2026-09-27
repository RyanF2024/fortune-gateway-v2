import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { AlertsPanel } from "@/components/gateway/AlertsPanel";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { inputCls, useCurrentOrg } from "@/lib/registry";
import { fmtMs, fmtPct, fmtUsd, runTone, since, summarize, useRuns, type RunRow } from "@/lib/runtime-queries";

export const Route = createFileRoute("/_authenticated/app/runtime")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Runtime — FORTUNE//GATEWAY" },
      { name: "description", content: "Live runs, latency, cost and provider and model health for your Gateway." },
      { property: "og:title", content: "Runtime — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Live runs, latency, cost and provider and model health." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Runtime,
});

const STATUSES = ["ALL", "COMPLETED", "FAILED", "TIMEOUT", "CANCELLED", "EXECUTING"];
const healthTone = (h: string) => (h === "HEALTHY" ? "verified" : h === "DEGRADED" ? "attention" : h === "DOWN" ? "blocked" : "runtime") as "verified" | "attention" | "blocked" | "runtime";

function groupBy(runs: RunRow[], key: (r: RunRow) => string | null) {
  const m = new Map<string, RunRow[]>();
  for (const r of runs) { const k = key(r); if (k) m.set(k, [...(m.get(k) ?? []), r]); }
  return m;
}

function Runtime() {
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const runs = useRuns(orgId);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");

  const registry = useQuery({
    queryKey: ["runtime-registry", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const [p, m] = await Promise.all([
        supabase.from("providers").select("id, name, provider_type, status, health_status, health_latency_ms").eq("organisation_id", orgId),
        supabase.from("models").select("id, name, model_identifier, status, availability, provider_id").eq("organization_id", orgId),
      ]);
      return { providers: p.data ?? [], models: m.data ?? [] };
    },
  });

  const all = runs.data ?? [];
  const day = since(all, 24);
  const s = summarize(day);
  const cacheHits = day.filter((r) => r.metadata?.["cache_hit"]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter((r) => (status === "ALL" || r.status === status) && (!needle ||
      [r.trace_id, r.id, r.models?.model_identifier, r.requested_model, r.applications?.name, r.error_code].some((v) => v?.toLowerCase().includes(needle))));
  }, [all, q, status]);
  const byProvider = groupBy(day, (r) => r.selected_provider_id);
  const byModel = groupBy(day, (r) => r.selected_model_id);

  return (
    <AppShell live title="Runtime" subtitle="Every request the Gateway ran — speed, cost, failures and which provider served it.">
      {!orgId ? <NoOrg loading={loading} /> : (
        <>
          <div className="mb-4 flex items-center justify-between">
            <span className="mono-label">last 24 hours · refreshes every 10s</span>
            <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Metric label="runs" value={String(s.total)} note={`${s.failed} failed`} />
            <Metric label="success rate" value={fmtPct(s.successRate)} tone={s.successRate != null && s.successRate < 0.95 ? "attention" : "verified"} />
            <Metric label="latency p50 / p95" value={fmtMs(s.p50)} note={`p95 ${fmtMs(s.p95)}`} tone="inference" />
            <Metric label="cost" value={fmtUsd(s.cost)} tone="improve" />
            <Metric label="tokens" value={s.tokens.toLocaleString()} tone="context" />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Metric label="cache hit rate" value={fmtPct(day.length ? cacheHits.length / day.length : null)} note={`${cacheHits.length} hits`} tone="context" />
            <Metric label="cost saved by cache" value={fmtUsd(cacheHits.reduce((a, r) => a + Number(r.metadata?.["saved_cost_usd"] ?? 0), 0))} tone="improve" />
            <Metric label="time saved by cache" value={fmtMs(cacheHits.reduce((a, r) => a + Number(r.metadata?.["saved_latency_ms"] ?? 0), 0))} tone="inference" />
          </div>
          <AlertsPanel orgId={orgId} className="mt-6" />

          <Panel className="mt-6" title="Runs" bodyClassName="p-0 sm:p-0">
            <div className="flex flex-wrap gap-2 border-b border-border p-3">
              <input className={inputCls + " min-w-[240px] flex-1"} placeholder="Search trace id, model, application, error…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search runs" />
              <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
                {STATUSES.map((x) => <option key={x}>{x}</option>)}
              </select>
            </div>
            {filtered.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">{all.length ? "No runs match." : "No runs yet. Send a request from the Developer page playground to see it here."}</p>
            ) : (
              <DataTable
                columns={["when", "trace", "application", "model", "latency", "tokens", "cost", "status"]}
                rows={filtered.slice(0, 100).map((r) => [
                  new Date(r.created_at).toLocaleTimeString(),
                  <Link key="l" to="/app/runs/$id" params={{ id: r.id }} className="text-runtime hover:underline">{r.trace_id.slice(0, 16)}</Link>,
                  r.applications?.name ?? "—",
                  r.models?.model_identifier ?? r.requested_model ?? "—",
                  fmtMs(r.latency_ms),
                  r.total_tokens.toLocaleString(),
                  fmtUsd(Number(r.cost_amount)),
                  <StatusCapsule key="s" tone={runTone(r.status)}>{r.error_code ?? (r.metadata?.["cache_hit"] ? "CACHED" : r.status)}</StatusCapsule>,
                ])}
              />
            )}
          </Panel>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Panel title="Provider control room" bodyClassName="p-0 sm:p-0">
              <DataTable
                columns={["provider", "health", "runs 24h", "failures", "p95", "cost"]}
                rows={(registry.data?.providers ?? []).map((p) => {
                  const ps = summarize(byProvider.get(p.id) ?? []);
                  return [p.name ?? p.provider_type, <StatusCapsule key="h" tone={healthTone(p.health_status)}>{p.status === "DISABLED" ? "DISABLED" : p.health_status}</StatusCapsule>, ps.total, ps.failed, fmtMs(ps.p95), fmtUsd(ps.cost)];
                })}
              />
            </Panel>
            <Panel title="Model control room" bodyClassName="p-0 sm:p-0">
              <DataTable
                columns={["model", "availability", "runs 24h", "success", "p50", "cost"]}
                rows={(registry.data?.models ?? []).map((m) => {
                  const ms = summarize(byModel.get(m.id) ?? []);
                  return [m.model_identifier, m.status !== "ACTIVE" ? m.status : m.availability, ms.total, fmtPct(ms.successRate), fmtMs(ms.p50), fmtUsd(ms.cost)];
                })}
              />
            </Panel>
          </div>
        </>
      )}
    </AppShell>
  );
}
