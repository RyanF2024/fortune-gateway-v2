import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { PLANS, planByCode } from "@/lib/plans";
import { atLeast } from "@/lib/org-queries";
import { btnGhost, btnPrimary, inputCls, slugify, useCurrentOrg } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/portal")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Customer Portal — FORTUNE//GATEWAY" },
      { name: "description", content: "Choose your tier and see this month's usage and invoices." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PortalPage,
});

const SELF_SERVE = ["FREE", "BUILD", "PRO", "ASSURE"];
const usd = (n: number | null | undefined) => `$${Number(n ?? 0).toFixed(Number(n ?? 0) < 1 && Number(n ?? 0) > 0 ? 6 : 2)}`;

function PortalPage() {
  const { orgs, loading, orgId, setOrgId, org, role } = useCurrentOrg();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const tiers = useQuery({
    queryKey: ["plan-policies"],
    queryFn: async () => (await supabase.from("billing_plans").select("code, default_reasoning_effort, required_capabilities, platform_fee_rate, model_identifier")).data ?? [],
  });
  const usage = useQuery({
    queryKey: ["portal-usage", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const start = new Date(); start.setUTCDate(1); start.setUTCHours(0, 0, 0, 0);
      const { data } = await supabase.from("billing_usage_records").select("quantity, provider_cost_cents, billing_meters(name, unit)")
        .eq("organization_id", orgId).gte("period_start", start.toISOString());
      return data ?? [];
    },
  });
  const invoices = useQuery({
    queryKey: ["portal-invoices", orgId],
    enabled: !!orgId,
    queryFn: async () => (await supabase.from("billing_invoices").select("id, number, status, period_start, subscription_usd, managed_ai_cost_usd, platform_fee_usd, fee_rate, total_usd")
      .eq("organization_id", orgId).order("period_start", { ascending: false })).data ?? [],
  });

  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [name, setName] = useState("");

  async function createOrg(e: FormEvent) {
    e.preventDefault();
    const { data: u } = await supabase.auth.getUser();
    if (!u.user || !name.trim()) return;
    setBusy("create");
    const { error } = await supabase.from("organisations").insert({ user_id: u.user.id, name: name.trim(), slug: slugify(name), environment: "production", region: "eu-west" });
    setBusy(null);
    if (error) return setMsg(error.message);
    await qc.invalidateQueries({ queryKey: ["orgs"] });
  }

  async function choose(code: string) {
    if (!orgId) return;
    setBusy(code); setMsg(null);
    const { error } = await supabase.rpc("choose_plan", { _org: orgId, _plan: code });
    setBusy(null);
    if (error) return setMsg(error.message);
    setMsg(`You're now on ${planByCode(code).name}.`);
    await qc.invalidateQueries();
  }

  async function signOut() {
    await qc.cancelQueries(); qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const current = (org?.plan ?? "").toUpperCase();
  const canChange = atLeast(role, "ADMIN") && org?.organization_type === "CUSTOMER";
  const policy = (code: string) => tiers.data?.find((t) => t.code === code);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="flex items-center justify-between border-b border-border px-6 py-4">
        <Link to="/" className="font-mono text-sm tracking-widest">FORTUNE//GATEWAY <span className="text-muted-foreground">· customer portal</span></Link>
        <div className="flex items-center gap-3">
          {orgs.length > 1 && (
            <select className={inputCls} value={orgId} onChange={(e) => setOrgId(e.target.value)}>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          )}
          <Link to="/app" className={btnGhost}>Control plane</Link>
          <button className={btnGhost} onClick={signOut}>Sign out</button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {loading ? <p className="mono-label">loading…</p> : !org ? (
          <Panel title="Create your organisation">
            <form onSubmit={createOrg} className="flex flex-wrap gap-3">
              <input className={`${inputCls} flex-1`} placeholder="Company name" value={name} onChange={(e) => setName(e.target.value)} />
              <button className={btnPrimary} disabled={busy === "create" || !name.trim()}>Create — starts on Free</button>
            </form>
            {msg && <p className="mt-3 text-sm text-destructive">{msg}</p>}
          </Panel>
        ) : (
          <>
            <div>
              <div className="mono-label">{org.name}</div>
              <h1 className="mt-1 text-3xl font-semibold">Current tier: {planByCode(current).name}</h1>
              <p className="mt-1 text-sm text-muted-foreground">Platform fee {(Number(org.platform_fee_rate) * 100).toFixed(1)}% on AI usage. Plan changes are recorded straight away — no card is charged yet.</p>
              {msg && <p className="mt-2 text-sm text-primary">{msg}</p>}
            </div>

            <Panel title="Choose a tier">
              {org.organization_type !== "CUSTOMER" ? <p className="text-sm text-muted-foreground">Internal organisations don't choose a tier.</p> : (
                <div className="grid gap-3 md:grid-cols-4">
                  {PLANS.filter((p) => SELF_SERVE.includes(p.code)).map((p) => {
                    const pol = policy(p.code);
                    const active = p.code === current;
                    return (
                      <div key={p.code} className={`flex flex-col rounded-sm border p-4 ${active ? "border-primary" : "border-border"}`}>
                        <div className="mono-label">{p.name}</div>
                        <div className="mt-1 font-mono text-2xl">{p.price}<span className="text-xs text-muted-foreground"> /mo</span></div>
                        <p className="mt-2 text-xs text-muted-foreground">{p.line}</p>
                        {pol && (
                          <ul className="mt-3 space-y-1 text-xs">
                            <li>Model: <span className="font-mono">{pol.model_identifier}</span></li>
                            <li>Thinking level: <span className="font-mono">{pol.default_reasoning_effort}</span></li>
                            <li>Abilities: <span className="font-mono">{(pol.required_capabilities ?? []).join(", ")}</span></li>
                            <li>Platform fee: <span className="font-mono">{(Number(pol.platform_fee_rate) * 100).toFixed(1)}%</span></li>
                          </ul>
                        )}
                        <div className="mt-auto pt-4">
                          {active ? <StatusCapsule tone="verified">current</StatusCapsule> : (
                            <button className={btnPrimary} disabled={!canChange || !!busy} onClick={() => choose(p.code)}>
                              {busy === p.code ? "Saving…" : `Switch to ${p.name}`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {!canChange && org.organization_type === "CUSTOMER" && <p className="mt-3 text-xs text-muted-foreground">Only organisation owners and admins can change the tier.</p>}
              <p className="mt-3 text-xs text-muted-foreground">Need Enterprise? <a className="text-primary" href="mailto:sales@fortune.run">Talk to us</a>.</p>
            </Panel>

            <Panel title="Usage this month">
              {usage.isLoading ? <p className="mono-label">loading…</p> : !usage.data?.length ? <p className="text-sm text-muted-foreground">No usage yet this month.</p> : (
                <DataTable columns={["Meter", "Used", "AI cost"]} rows={usage.data.map((u: any) => [u.billing_meters?.name ?? "—", `${Number(u.quantity).toLocaleString()} ${u.billing_meters?.unit ?? ""}`, usd((u.provider_cost_cents ?? 0) / 100)])} />
              )}
            </Panel>

            <Panel title="Invoices">
              {invoices.isLoading ? <p className="mono-label">loading…</p> : !invoices.data?.length ? <p className="text-sm text-muted-foreground">No invoices yet. A draft starts with your first AI request of the month.</p> : (
                <DataTable columns={["Period", "Status", "Plan", "AI usage", "Fee", "Total"]} rows={invoices.data.map((i) => [
                  i.period_start ? new Date(i.period_start).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "—",
                  <StatusCapsule key="s" tone={i.status === "PAID" ? "verified" : i.status === "DRAFT" ? "attention" : "runtime"}>{i.status}</StatusCapsule>,
                  usd(i.subscription_usd), usd(i.managed_ai_cost_usd), `${usd(i.platform_fee_usd)} (${(Number(i.fee_rate) * 100).toFixed(1)}%)`, usd(i.total_usd),
                ])} />
              )}
            </Panel>
          </>
        )}
      </main>
    </div>
  );
}
