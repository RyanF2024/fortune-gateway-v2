import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/gateway/AppShell";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { planByCode } from "@/lib/plans";
import { useCurrentOrg } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/billing")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Billing — FORTUNE//GATEWAY" },
      { name: "description", content: "Current plan, AI provider billing, usage, credits and invoices for your organisation." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BillingPage,
});

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

function Row({ label, value, note }: { label: string; value: React.ReactNode; note?: string }) {
  return (
    <div className="border-b border-border py-3 last:border-0">
      <div className="mono-label">{label}</div>
      <div className="mt-1 font-mono text-lg">{value}</div>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function BillingPage() {
  const { orgs, loading, orgId, setOrgId, org, role } = useCurrentOrg();
  const sub = useQuery({
    queryKey: ["billing-sub", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("billing_subscriptions").select("plan_code, status, provider_billing, current_period_end")
        .eq("organization_id", orgId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const credits = useQuery({
    queryKey: ["billing-credits", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("billing_credits").select("enabled, balance_cents").eq("organization_id", orgId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const invoices = useQuery({
    queryKey: ["billing-invoices", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("billing_invoices").select("id, number, status, period_start, fee_rate, subscription_usd, managed_ai_cost_usd, byok_ai_cost_usd, platform_fee_usd, total_usd, created_at, hosted_url, billing_invoice_lines(kind, description, quantity, amount_usd, charged)")
        .eq("organization_id", orgId).order("period_start", { ascending: false }).limit(24);
      if (error) throw error;
      return data ?? [];
    },
  });

  const usage = useQuery({
    queryKey: ["billing-usage", orgId, org?.plan],
    enabled: !!orgId,
    queryFn: async () => {
      const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
      const [u, r] = await Promise.all([
        supabase.from("billing_usage_records").select("quantity, platform_amount_cents, provider_cost_cents, meter_id, billing_meters(key, name, unit)")
          .eq("organization_id", orgId).gte("period_start", start.toISOString()),
        supabase.from("billing_price_rules").select("meter_id, included_quantity").eq("plan_code", String(org?.plan ?? "").toUpperCase()),
      ]);
      if (u.error) throw u.error;
      const inc = new Map((r.data ?? []).map((x) => [x.meter_id, Number(x.included_quantity)]));
      const rows = (u.data ?? []).map((x) => ({ ...x, included: inc.get(x.meter_id) ?? null }));
      return {
        rows,
        providerCents: rows.reduce((a, x) => a + x.provider_cost_cents, 0),
        platformCents: rows.reduce((a, x) => a + x.platform_amount_cents, 0),
      };
    },
  });
  const usageTable = !usage.data?.rows.length ? (
    <p className="text-sm text-muted-foreground">No usage this month yet. Every request, token, tool call and cache hit is counted here.</p>
  ) : (
    <DataTable
      columns={["meter", "used this month", "included in plan", "platform charge"]}
      rows={usage.data.rows.map((x) => [
        x.billing_meters?.name ?? "—",
        `${Number(x.quantity).toLocaleString()} ${x.billing_meters?.unit ?? ""}`,
        x.included == null ? "—" : Number(x.included).toLocaleString(),
        money(x.platform_amount_cents),
      ])}
    />
  );

  const internal = org?.organization_type === "INTERNAL";
  const plan = planByCode(sub.data?.plan_code ?? org?.plan);
  const providerBilling = sub.data?.provider_billing === "GATEWAY_MANAGED" ? "Gateway-managed" : "BYOK";

  return (
    <AppShell live title="Billing" subtitle="Platform fees and AI provider costs, always kept separate.">
      {!orgId ? <NoOrg loading={loading} /> : (
        <div className="space-y-4">
          <div className="flex justify-end"><OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} /></div>

          {internal ? (
            <Panel title="Internal tenant" action={<StatusCapsule tone="verified">FOUNDER</StatusCapsule>}>
              <Row label="plan" value="FOUNDER" />
              <Row label="platform fee" value="$0" note="FORTUNE never pays platform fees." />
              <Row label="billing mode" value={org?.billing_mode ?? "INTERNAL"} />
              <Row label="provider cost this month" value={money(usage.data?.providerCents ?? 0)} note="Actual provider cost recorded from real runs — nothing is estimated." />
            </Panel>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Current plan" action={sub.data ? <StatusCapsule tone="runtime">{sub.data.status}</StatusCapsule> : undefined}>
                <Row label="plan" value={plan.name.toUpperCase()} note={plan.line} />
                <Row label="price" value={`${plan.price}${plan.cadence === "per month" ? "/month" : ""}`} />
                <Row label="platform fee" value={`${(Number(org?.platform_fee_rate ?? 0) * 100).toFixed(1).replace(/\.0$/, "")}% of AI usage`} note="Added on top of AI cost. On your own provider keys you pay only this fee." />
                <Row label="ai provider billing" value={providerBilling} note={providerBilling === "BYOK" ? "Your providers bill you directly with your own keys." : "Provider costs passed through at cost, listed separately."} />
                <Link to="/pricing" className="mt-3 inline-block font-mono text-[11px] uppercase tracking-[0.14em] text-runtime">Compare plans →</Link>
                <p className="mt-2 text-xs text-muted-foreground">Plan changes and payments open with the runtime. No charges are taken today.</p>
              </Panel>
              <Panel title="Usage and credits">
                <Row label="provider cost this month" value={money(usage.data?.providerCents ?? 0)} note="Listed separately from platform charges." />
                <Row label="platform charges this month" value={money(usage.data?.platformCents ?? 0)} note="Usage beyond your plan's included amounts. No payments are taken yet." />
                <Row label="credits" value={credits.data?.enabled ? money(credits.data.balance_cents) : "Not enabled"} />
              </Panel>
            </div>
          )}

          <Panel title="Usage this month">{usageTable}</Panel>

          <Panel title="Invoices">
            {invoices.isLoading ? <p className="mono-label">loading…</p> : !invoices.data?.length ? (
              <p className="text-sm text-muted-foreground">{internal ? "The internal tenant is never invoiced." : "No invoices yet. A draft starts with your first AI request of the month."}</p>
            ) : (
              <div className="space-y-4">
                {invoices.data.filter((i) => i.status === "DRAFT").map((i) => (
                  <div key={i.id} className="rounded-md border border-border p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="mono-label">{new Date(i.period_start ?? i.created_at).toLocaleDateString(undefined, { month: "long", year: "numeric" })} · in progress</span>
                      <StatusCapsule tone="runtime">DRAFT</StatusCapsule>
                    </div>
                    <DataTable
                      columns={["item", "runs", "amount"]}
                      rows={[...(i.billing_invoice_lines ?? [])].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map((l) => [
                        l.description, l.kind === "SUBSCRIPTION" ? "—" : Number(l.quantity).toLocaleString(),
                        l.charged ? usd(l.amount_usd) : <span key="r" className="text-muted-foreground">{usd(l.amount_usd)} (not charged)</span>,
                      ])}
                    />
                    <div className="mt-2 flex justify-end font-mono text-sm">Total so far: {usd(i.total_usd)}</div>
                  </div>
                ))}
                <DataTable
                  columns={["month", "number", "plan", "ai cost", "platform fee", "total", "status"]}
                  rows={invoices.data.map((i) => [
                    new Date(i.period_start ?? i.created_at).toLocaleDateString(undefined, { month: "short", year: "numeric" }),
                    i.hosted_url ? <a key="n" href={i.hosted_url} target="_blank" rel="noreferrer" className="text-runtime">{i.number ?? "view"}</a> : i.number ?? "—",
                    usd(i.subscription_usd), usd(i.managed_ai_cost_usd), usd(i.platform_fee_usd), usd(i.total_usd), i.status,
                  ])}
                />
                <p className="text-xs text-muted-foreground">Drafts close automatically at month end. No payments are taken yet.</p>
              </div>
            )}
          </Panel>
        </div>
      )}
    </AppShell>
  );
}

const ORDER = ["SUBSCRIPTION", "MANAGED_AI", "PLATFORM_FEE", "BYOK_AI"];
function usd(v: number | string | null | undefined) {
  const n = Number(v ?? 0);
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 1 ? 4 : 2 })}`;
}
