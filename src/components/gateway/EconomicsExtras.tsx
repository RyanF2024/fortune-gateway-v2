// Economics extras: past periods, what-if savings calculator, FORTUNE platform view.
// All deterministic client-side math over RLS-scoped (or admin-RPC) data.
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { DataTable, Metric, Panel } from "@/components/gateway/primitives";
import { fmtUsd, fmtPct } from "@/lib/runtime-queries";
import type { Waste } from "@/lib/economics";

const n = (v: unknown) => Number(v || 0);

export function PastPeriods({ orgId, days }: { orgId: string; days: number }) {
  const q = useQuery({
    queryKey: ["eco-history", orgId, days],
    enabled: !!orgId,
    queryFn: async () => {
      const from = new Date(Date.now() - Math.max(days * 2, 180) * 86400_000).toISOString();
      const { data, error } = await supabase.from("ai_tasks").select("created_at, cost_amount, status")
        .eq("organization_id", orgId).gte("created_at", from).limit(20000);
      if (error) throw error;
      return data ?? [];
    },
  });
  const rows = q.data ?? [];
  const now = Date.now();
  const inWin = (t: { created_at: string }, a: number, b: number) => { const x = new Date(t.created_at).getTime(); return x >= now - a * 86400_000 && x < now - b * 86400_000; };
  const sum = (r: typeof rows) => r.reduce((a, t) => a + n(t.cost_amount), 0);
  const cur = rows.filter((t) => inWin(t, days, 0)); const prev = rows.filter((t) => inWin(t, days * 2, days));
  const delta = sum(prev) ? (sum(cur) - sum(prev)) / sum(prev) : null;
  const months = new Map<string, { cost: number; runs: number; ok: number }>();
  for (const t of rows) { const k = t.created_at.slice(0, 7); const m = months.get(k) ?? { cost: 0, runs: 0, ok: 0 }; m.cost += n(t.cost_amount); m.runs++; if (t.status === "COMPLETED") m.ok++; months.set(k, m); }
  const list = [...months.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 6);
  return (
    <Panel title="Looking back" className="mt-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label={`this ${days}d`} value={fmtUsd(sum(cur))} note={`${cur.length} runs`} tone="attention" />
        <Metric label={`previous ${days}d`} value={fmtUsd(sum(prev))} note={`${prev.length} runs`} tone="runtime" />
        <Metric label="change" value={delta == null ? "—" : `${delta >= 0 ? "+" : ""}${(delta * 100).toFixed(1)}%`} note={delta == null ? "no earlier spend" : "vs previous period"} tone={delta != null && delta > 0 ? "blocked" : "verified"} />
      </div>
      <div className="mt-4">
        {list.length === 0 ? <p className="text-sm text-muted-foreground">No past months yet.</p> : (
          <DataTable columns={["month", "spend", "runs", "success", "cost / success"]}
            rows={list.map(([m, v]) => [m, fmtUsd(v.cost), v.runs, fmtPct(v.runs ? v.ok / v.runs : null), v.ok ? fmtUsd(v.cost / v.ok) : "—"])} />
        )}
      </div>
    </Panel>
  );
}

function Slider({ label, value, set }: { label: string; value: number; set: (v: number) => void }) {
  return (
    <label className="block font-mono text-xs">
      <div className="flex justify-between"><span className="mono-label">{label}</span><span>{value}%</span></div>
      <input type="range" min={0} max={100} value={value} onChange={(e) => set(Number(e.target.value))} className="mt-1 w-full accent-primary" />
    </label>
  );
}

export function WhatIf({ total, days, waste, cheaperSaving }: { total: number; days: number; waste: Waste[]; cheaperSaving: number }) {
  const [cache, setCache] = useState(50); const [trim, setTrim] = useState(30); const [retry, setRetry] = useState(50); const [swap, setSwap] = useState(0);
  const scale = 30 / Math.max(1, days);
  const w = (t: string) => waste.find((x) => x.type === t)?.cost ?? 0;
  const parts = [
    ["cache repeated requests", w("DUPLICATE") * cache / 100],
    ["trim excess context", w("CONTEXT") * trim / 100],
    ["cut failed attempts", w("RETRY") * retry / 100],
    ["move short answers to cheapest model", cheaperSaving * swap / 100],
  ] as const;
  const saved = parts.reduce((a, [, v]) => a + v, 0);
  return (
    <Panel title="What-if savings calculator (estimate)" className="mt-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <Slider label="repeats served from cache" value={cache} set={setCache} />
          <Slider label="excess context removed" value={trim} set={setTrim} />
          <Slider label="failed attempts avoided" value={retry} set={setRetry} />
          <Slider label="short answers on cheapest model" value={swap} set={setSwap} />
        </div>
        <div>
          <dl className="space-y-2 font-mono text-sm">
            {parts.map(([l, v]) => <div key={l} className="flex justify-between gap-3"><dt className="mono-label">{l}</dt><dd>{fmtUsd(v * scale)}/mo</dd></div>)}
          </dl>
          <div className="mt-4 border-t border-border pt-3 font-mono">
            <div className="flex justify-between"><span>monthly spend now</span><span>{fmtUsd(total * scale)}</span></div>
            <div className="flex justify-between text-primary"><span>projected saving</span><span>{fmtUsd(saved * scale)} ({total ? fmtPct(saved / total) : "—"})</span></div>
            <div className="flex justify-between"><span>projected spend</span><span>{fmtUsd((total - saved) * scale)}</span></div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Based on waste observed in this window, scaled to 30 days. Model swaps need quality evaluation first.</p>
        </div>
      </div>
    </Panel>
  );
}

type AdminEco = {
  customers: { id: string; name: string; plan: string; organization_type: string; platform_fee_rate: number; runs: number; ai_cost: number; byok_cost: number }[];
  invoices: { month: string; subscription: number; fees: number; managed_ai: number; byok_ai: number; total: number; invoices: number }[];
};

export function FortuneView({ days }: { days: number }) {
  const q = useQuery({
    queryKey: ["admin-economics", days],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_economics", { _days: days });
      if (error) return null;
      return data as unknown as AdminEco;
    },
  });
  const d = q.data;
  if (!d) return null; // not a platform admin
  const cust = d.customers.filter((c) => c.organization_type === "CUSTOMER");
  const internal = d.customers.filter((c) => c.organization_type === "INTERNAL");
  const managed = cust.reduce((a, c) => a + n(c.ai_cost) - n(c.byok_cost), 0);
  const fees = cust.reduce((a, c) => a + n(c.ai_cost) * n(c.platform_fee_rate), 0);
  const internalCost = internal.reduce((a, c) => a + n(c.ai_cost), 0);
  const subs = n(d.invoices[0]?.subscription);
  const revenue = fees + subs;
  return (
    <Panel title={`FORTUNE platform view · last ${days} days (admin only)`} className="mt-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="platform revenue" value={fmtUsd(revenue)} note={`fees ${fmtUsd(fees)} + subs ${fmtUsd(subs)} (this month)`} tone="verified" />
        <Metric label="managed ai resold" value={fmtUsd(managed)} note="pass-through at cost" tone="inference" />
        <Metric label="gross margin" value={fmtUsd(revenue - internalCost)} note={`after FORTUNE internal AI cost ${fmtUsd(internalCost)}`} tone="attention" />
        <Metric label="customer spend" value={fmtUsd(cust.reduce((a, c) => a + n(c.ai_cost), 0))} note={`${cust.length} customer orgs`} tone="runtime" />
      </div>
      <div className="mt-4 grid gap-6 lg:grid-cols-2">
        <DataTable columns={["customer", "plan", "runs", "ai spend", "fee"]}
          rows={cust.slice(0, 10).map((c) => [c.name, c.plan, c.runs, fmtUsd(n(c.ai_cost)), fmtUsd(n(c.ai_cost) * n(c.platform_fee_rate))])} />
        {d.invoices.length === 0 ? <p className="text-sm text-muted-foreground">No invoices yet.</p> : (
          <DataTable columns={["month", "subs", "fees", "managed ai", "invoiced"]}
            rows={d.invoices.map((i) => [i.month, fmtUsd(n(i.subscription)), fmtUsd(n(i.fees)), fmtUsd(n(i.managed_ai)), fmtUsd(n(i.total))])} />
        )}
      </div>
    </Panel>
  );
}
