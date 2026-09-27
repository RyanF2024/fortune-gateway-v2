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
      const { data, error } = await supabase.from("billing_invoices").select("id, number, status, platform_amount_cents, provider_amount_cents, created_at, hosted_url")
        .eq("organization_id", orgId).order("created_at", { ascending: false }).limit(24);
      if (error) throw error;
      return data ?? [];
    },
  });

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
              <Row label="provider costs" value="Tracked internally" note="Real provider cost and performance are recorded once the runtime is live — nothing is estimated." />
            </Panel>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Current plan" action={sub.data ? <StatusCapsule tone="runtime">{sub.data.status}</StatusCapsule> : undefined}>
                <Row label="plan" value={plan.name.toUpperCase()} note={plan.line} />
                <Row label="price" value={`${plan.price}${plan.cadence === "per month" ? "/month" : ""}`} />
                <Row label="ai provider billing" value={providerBilling} note={providerBilling === "BYOK" ? "Your providers bill you directly with your own keys." : "Provider costs passed through at cost, listed separately."} />
                <Link to="/pricing" className="mt-3 inline-block font-mono text-[11px] uppercase tracking-[0.14em] text-runtime">Compare plans →</Link>
                <p className="mt-2 text-xs text-muted-foreground">Plan changes and payments open with the runtime. No charges are taken today.</p>
              </Panel>
              <Panel title="Usage and credits">
                <Row label="usage" value="Coming online with Runtime Phase" note="Requests, assurance runs and retained traces will be metered here." />
                <Row label="credits" value={credits.data?.enabled ? money(credits.data.balance_cents) : "Not enabled"} />
              </Panel>
            </div>
          )}

          <Panel title="Invoices">
            {invoices.isLoading ? <p className="mono-label">loading…</p> : !invoices.data?.length ? (
              <p className="text-sm text-muted-foreground">No invoices yet.</p>
            ) : (
              <DataTable
                columns={["date", "number", "platform", "provider", "status"]}
                rows={invoices.data.map((i) => [
                  new Date(i.created_at).toLocaleDateString(),
                  i.hosted_url ? <a key="n" href={i.hosted_url} target="_blank" rel="noreferrer" className="text-runtime">{i.number ?? "view"}</a> : i.number ?? "—",
                  money(i.platform_amount_cents),
                  money(i.provider_amount_cents),
                  i.status,
                ])}
              />
            )}
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
