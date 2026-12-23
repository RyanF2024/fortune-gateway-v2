import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { BudgetsPanel } from "@/components/gateway/BudgetsPanel";
import { TenantEconomicsPanel } from "@/components/gateway/TenantEconomicsPanel";
import { FortuneView, PastPeriods, WhatIf } from "@/components/gateway/EconomicsExtras";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { OutcomeEvidencePanel } from "@/components/gateway/OutcomeEvidencePanel";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { useCurrentOrg } from "@/lib/registry";
import { fmtUsd, fmtPct, runTone } from "@/lib/runtime-queries";
import { dailySpend, detectWaste, groupCost, kpis, opportunities, useEconomicsData, type EcoTask } from "@/lib/economics";

export const Route = createFileRoute("/_authenticated/app/economics")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Economics — FORTUNE//GATEWAY" },
      { name: "description", content: "What AI cost, where the money went, what is wasted and what could be saved." },
      { property: "og:title", content: "Economics — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Where the money went: spend, cost per success, waste and savings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Economics,
});

const DIMS = { application: "Application", model: "Model", provider: "Provider", agent: "Agent" } as const;
type Dim = keyof typeof DIMS;
const confTone = (c: string) => (c === "HIGH" ? "verified" : c === "MEDIUM" ? "attention" : "runtime") as "verified" | "attention" | "runtime";

function exportCsv(tasks: EcoTask[], days: number) {
  const esc = (v: unknown) => { let t = String(v ?? ""); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
  const head = ["created_at", "trace_id", "status", "application", "agent", "model", "provider", "connection", "input_tokens", "output_tokens", "cost_usd", "latency_ms", "cache_hit"];
  const lines = tasks.map((t) => [t.created_at, t.trace_id, t.status, t.applications?.name, t.agents?.name, t.models?.model_identifier, t.providers?.name, t.providers?.connection_mode, t.input_tokens, t.output_tokens, t.cost_amount, t.latency_ms, t.metadata?.["cache_hit"] ? "yes" : "no"].map(esc).join(","));
  const url = URL.createObjectURL(new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" }));
  const a = document.createElement("a"); a.href = url; a.download = `economics-${days}d-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
}

function Economics() {
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const [days, setDays] = useState(30);
  const [dim, setDim] = useState<Dim>("application");
  const [evidence, setEvidence] = useState<{ title: string; rows: EcoTask[] } | null>(null);
  const q = useEconomicsData(orgId, days);
  const d = q.data;

  const calc = useMemo(() => {
    if (!d) return null;
    const k = kpis(d.tasks, d.execs, d.evaluations);
    const waste = detectWaste(d.tasks, d.execs);
    const by = {
      application: groupCost(d.tasks, (t) => [t.application_id, t.applications?.name ?? "—"]),
      model: groupCost(d.tasks, (t) => (t.selected_model_id ? [t.selected_model_id, t.models?.model_identifier ?? "—"] : null)),
      provider: groupCost(d.tasks, (t) => (t.selected_provider_id ? [t.selected_provider_id, t.providers?.name ?? "—"] : null)),
      agent: groupCost(d.tasks, (t) => [t.agent_id ?? "none", t.agents?.name ?? "No agent"]),
    };
    return { k, waste, by, trend: dailySpend(d.tasks, days), opps: opportunities(d.tasks, waste, d.models, days) };
  }, [d, days]);

  const internal = d?.org?.organization_type === "INTERNAL";
  const fee = Number(d?.org?.platform_fee_rate ?? 0);
  const max = Math.max(...(calc?.trend.map((t) => t.cost) ?? [0]), 0.000001);
  const show = (title: string, ids: string[]) => setEvidence({ title, rows: (d?.tasks ?? []).filter((t) => ids.includes(t.id)) });

  return (
    <AppShell live title="Economics" subtitle="What AI cost, where the money went, why, what is wasted — and what could be saved.">
      {!orgId ? <NoOrg loading={loading} /> : q.isError && !calc ? <p className="text-sm text-destructive">Economics could not load. <button className="underline" onClick={() => q.refetch()}>Try again</button></p> : !calc ? <p className="text-sm text-muted-foreground">Loading economics…</p> : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1">
              {[7, 30, 90].map((x) => (
                <button key={x} onClick={() => setDays(x)} className={`rounded-sm border px-2.5 py-1 font-mono text-[11px] ${days === x ? "border-primary text-primary" : "border-border text-muted-foreground"}`}>{x}d</button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => exportCsv(d!.tasks, days)} className="rounded-sm border border-border px-2.5 py-1 font-mono text-[11px] text-muted-foreground hover:text-foreground">export csv</button>
              <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Metric label="total ai spend" value={fmtUsd(calc.k.total)} note={`${calc.k.runs} runs · ${days}d`} tone="attention" />
            <Metric label="cost / completed run" value={calc.k.costPerSuccess == null ? "—" : fmtUsd(calc.k.costPerSuccess)} note={`${calc.k.success} completed · not proof of usefulness`} tone="inference" />
            <Metric label="cost / successful outcome" value={calc.k.costPerSuccessfulOutcome.value == null ? "—" : fmtUsd(calc.k.costPerSuccessfulOutcome.value)} note={`${calc.k.costPerSuccessfulOutcome.successes} proven · ${fmtPct(calc.k.costPerSuccessfulOutcome.coverage)} coverage · reporting only`} tone="verified" />
            <Metric label="waste (est.)" value={fmtUsd(calc.waste.reduce((a, w) => a + w.cost, 0))} note={calc.k.total ? fmtPct(calc.waste.reduce((a, w) => a + w.cost, 0) / calc.k.total) + " of spend" : "no spend yet"} tone="blocked" />
            <Metric label="saved by cache" value={fmtUsd(calc.k.cacheSaved)} note={`${calc.k.cacheHits} hits`} tone="verified" />
            <Metric label="platform fee" value={internal ? "$0" : fmtUsd(calc.k.managed * fee + calc.k.byok * fee)} note={internal ? "INTERNAL tenant · 0%" : `${(fee * 100).toFixed(1)}% of AI cost`} tone="runtime" />
          </div>

          <OutcomeEvidencePanel orgId={orgId} days={days} mode="economics" className="mt-6" />

          <BudgetsPanel orgId={orgId} canEdit={role === "ADMIN" || role === "ORG_OWNER" || role === "PLATFORM_OWNER"} className="mt-6" />
          <TenantEconomicsPanel orgId={orgId} canEdit={role === "ADMIN" || role === "ORG_OWNER" || role === "PLATFORM_OWNER"} className="mt-6" />

          <Panel title={`AI spend · last ${days} days`} className="mt-6">
            {calc.k.runs === 0 ? <p className="text-sm text-muted-foreground">No runs in this window yet. Send a request from the Developer page playground.</p> : (
              <div className="flex h-36 items-end gap-px" role="img" aria-label="Daily AI spend">
                {calc.trend.map((t) => (
                  <div key={t.day} title={`${t.day}: ${fmtUsd(t.cost)} · ${t.runs} runs`} className="flex-1 bg-primary/70 hover:bg-primary" style={{ height: `${Math.max(t.runs ? 3 : 0, (t.cost / max) * 100)}%` }} />
                ))}
              </div>
            )}
          </Panel>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Panel title="Where is your AI money going?" action={
              <select className="rounded-sm border border-border bg-transparent px-2 py-1 font-mono text-[11px]" value={dim} onChange={(e) => setDim(e.target.value as Dim)} aria-label="Group by">
                {Object.entries(DIMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>}>
              {calc.by[dim].length === 0 ? <p className="text-sm text-muted-foreground">Nothing to attribute yet.</p> : (
                <ul className="space-y-2">
                  {calc.by[dim].slice(0, 8).map((g) => (
                    <li key={g.key}>
                      <button className="w-full text-left" onClick={() => show(`${DIMS[dim]}: ${g.label}`, g.taskIds)}>
                        <div className="flex items-baseline justify-between gap-3 font-mono text-xs">
                          <span><span className="text-primary">{fmtPct(g.share)}</span> {g.label}</span>
                          <span className="text-muted-foreground">{fmtUsd(g.cost)} · {g.runs} runs · {g.success ? fmtUsd(g.cost / g.success) : "—"}/completed</span>
                        </div>
                        <div className="mt-1 h-1 bg-border"><div className="h-1 bg-primary" style={{ width: `${g.share * 100}%` }} /></div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="What is wasting money?">
              <ol className="space-y-3">
                {calc.waste.map((w, i) => (
                  <li key={w.type} className="border-b border-border/60 pb-3 last:border-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm">{i + 1}. {w.title}</span>
                      <span className="font-mono text-sm">{fmtUsd(w.cost)}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{w.why}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <StatusCapsule tone={confTone(w.confidence)}>{w.confidence} confidence</StatusCapsule>
                      <span className="font-mono text-[11px] text-muted-foreground">next: {w.action}</span>
                      {w.evidence.length > 0 && <button className="font-mono text-[11px] text-runtime hover:underline" onClick={() => show(w.title, w.evidence.map((e) => e.id))}>evidence ({w.evidence.length})</button>}
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>

          <Panel title="What could save money? (estimates, not confirmed waste)" className="mt-6" bodyClassName="p-0">
            {calc.opps.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No savings opportunities detected in this window.</p> : (
              <DataTable columns={["confidence", "opportunity", "potential / month", "basis"]}
                rows={calc.opps.map((o) => [
                  <StatusCapsule key="c" tone={confTone(o.confidence)}>{o.confidence}</StatusCapsule>, o.title,
                  o.monthlyLow === o.monthlyHigh ? fmtUsd(o.monthlyLow) : `${fmtUsd(o.monthlyLow)}–${fmtUsd(o.monthlyHigh)}`, o.basis,
                ])} />
            )}
          </Panel>

          <WhatIf total={calc.k.total} days={days} waste={calc.waste}
            cheaperSaving={(() => { const o = calc.opps.find((x) => x.title.startsWith("Evaluate")); return o ? o.monthlyHigh / 0.8 / (30 / days) : 0; })()} />
          <PastPeriods orgId={orgId} days={days} />
          <FortuneView days={days} />

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Panel title="Cost structure">
              <dl className="space-y-2.5 font-mono text-sm">
                {[
                  ["managed ai cost", fmtUsd(calc.k.managed)],
                  ["byok provider cost (billed by provider)", fmtUsd(calc.k.byok)],
                  ["failed-run cost", fmtUsd(calc.k.failureCost)],
                  ["retry attempt cost", fmtUsd(calc.k.retryCost)],
                  ["cost / 1k tokens", calc.k.costPer1kTokens == null ? "—" : fmtUsd(calc.k.costPer1kTokens)],
                  ["tool calls recorded", String(d!.toolCalls)],
                ].map(([l, v]) => <div key={l} className="flex justify-between gap-3"><dt className="mono-label">{l}</dt><dd>{v}</dd></div>)}
              </dl>
            </Panel>
            <Panel title="Expensive workflows" bodyClassName="p-0">
              <DataTable columns={["application", "spend", "runs", "completion rate", "cost / completed"]}
                rows={calc.by.application.slice(0, 6).map((g) => [g.label, fmtUsd(g.cost), g.runs, fmtPct(g.runs ? g.success / g.runs : null), g.success ? fmtUsd(g.cost / g.success) : "—"])} />
            </Panel>
          </div>

          {evidence && (
            <Panel title={`Evidence — ${evidence.title}`} className="mt-6" bodyClassName="p-0"
              action={<button className="font-mono text-[11px] text-muted-foreground hover:text-foreground" onClick={() => setEvidence(null)}>close</button>}>
              <DataTable columns={["when", "trace", "application", "model", "in / out tokens", "cost", "status"]}
                rows={evidence.rows.slice(0, 50).map((r) => [
                  new Date(r.created_at).toLocaleString(),
                  <Link key="l" to="/app/runs/$id" params={{ id: r.id }} className="text-runtime hover:underline">{r.trace_id.slice(0, 16)}</Link>,
                  r.applications?.name ?? "—", r.models?.model_identifier ?? "—",
                  `${r.input_tokens.toLocaleString()} / ${r.output_tokens.toLocaleString()}`, fmtUsd(Number(r.cost_amount)),
                  <StatusCapsule key="s" tone={runTone(r.status)}>{r.metadata?.["cache_hit"] ? "CACHED" : r.status}</StatusCapsule>,
                ])} />
            </Panel>
          )}
        </>
      )}
    </AppShell>
  );
}
