import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import { Panel, SectionHeading } from "@/components/gateway/primitives";
import { PlanChooser } from "@/components/gateway/PlanChooser";
import { PLANS } from "@/lib/plans";

const pricingTiers = PLANS.filter((p) => p.public).map((p) => ({ ...p, highlight: p.code === "PRO" }));

// The narrative: each step is a higher level of control over AI — not a feature list.
const progression = [
  { name: "FREE", stage: "Experiment", blurb: "One gateway, your own keys. See exactly what you send to models." },
  { name: "BUILD", stage: "Ship", blurb: "Routing, fallback and cost tracking on a first production AI feature." },
  { name: "PRO", stage: "Operate", blurb: "Run AI like infrastructure — unlimited gateways, agents under contract, improvement loops." },
  { name: "ASSURE", stage: "Prove", blurb: "Evidence before every release: assurance runs, eval gates, tool governance." },
  { name: "ENTERPRISE", stage: "Scale", blurb: "Org-wide control — SSO, custom roles, dedicated regions, named support." },
] as const;

export const Route = createFileRoute("/pricing")({
  staticData: { sitemap: true },
  head: () => ({
    links: [{ rel: "canonical", href: "https://fortune-gateway-app.lovable.app/pricing" }],
    meta: [
      { title: "Pricing — FORTUNE//GATEWAY" },
      {
        name: "description",
        content: "Gateway plans from Free to Assure, plus BYOK and gateway-managed provider billing. Internal tenants pay $0 platform fees.",
      },
      { property: "og:title", content: "Pricing — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Plans from Free to Assure. Platform fees separate from AI provider costs." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://fortune-gateway-app.lovable.app/pricing" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Pricing,
});

function Pricing() {
  const [choose, setChoose] = useState(false);
  return (
    <div className="min-h-screen bg-void">
      {choose && <PlanChooser onClose={() => setChoose(false)} />}
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link to="/" className="font-mono text-xs tracking-[0.22em]">
            FORTUNE<span className="text-runtime">//</span>GATEWAY
          </Link>
          <Link
            to="/app"
            className="rounded-sm border border-runtime/60 bg-runtime/10 px-3 py-1.5 font-mono text-[11px] tracking-[0.14em] text-runtime uppercase"
          >
            Build your gateway →
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <SectionHeading
          eyebrow="pricing"
          title="Platform fees and AI costs are never mixed."
          subtitle="You always see what Gateway charges and what your providers charged, separately."
        />
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            onClick={() => setChoose(true)}
            className="rounded-sm border border-runtime/60 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-runtime hover:bg-runtime/10"
          >
            Help me choose a plan
          </button>
          <a
            href="/auth?next=portal"
            className="rounded-sm bg-primary px-4 py-2 font-mono text-[11px] uppercase tracking-[0.14em] text-primary-foreground"
          >
            Sign up &amp; choose a tier
          </a>
          <span className="font-mono text-[11px] text-muted-foreground">No card is charged yet — your tier choice is recorded on your invoices.</span>
        </div>

        <section className="mt-12">
          <div className="rule-heading mb-3 text-muted-foreground">
            The progression — each step buys a higher level of control over AI, not more features
          </div>
          <div className="panel grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1fr]">
            {progression.map((s, i) => (
              <Fragment key={s.name}>
                <div className="p-5 lg:p-6">
                  <div className="mono-label">
                    {String(i + 1).padStart(2, "0")} · {s.name}
                  </div>
                  <div className="mt-2 text-2xl font-semibold tracking-tight">{s.stage}</div>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{s.blurb}</p>
                </div>
                {i < progression.length - 1 && (
                  <div
                    aria-hidden="true"
                    className="flex items-center justify-center py-2 text-runtime lg:py-0"
                  >
                    <span className="hidden lg:inline font-mono text-sm">→</span>
                    <span className="lg:hidden font-mono text-sm">↓</span>
                  </div>
                )}
              </Fragment>
            ))}
          </div>
        </section>

        <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {pricingTiers.map((t) => (
            <div key={t.name} className={`panel flex flex-col p-5 ${t.highlight ? "border-runtime/60" : ""}`}>
              <div className="rule-heading text-muted-foreground">{t.name}</div>
              <div className="mt-3 font-mono text-3xl">{t.price}</div>
              <div className="mono-label mt-1">{t.cadence}</div>
              <p className="mt-4 text-sm">{t.line}</p>
              <ul className="mt-4 flex-1 space-y-1.5">
                {t.features.map((f) => (
                  <li key={f} className="font-mono text-[11px] text-muted-foreground">
                    — {f}
                  </li>
                ))}
              </ul>
              <Link
                to="/app"
                className={`mt-5 rounded-sm px-3 py-2 text-center font-mono text-[11px] tracking-[0.14em] uppercase ${
                  t.highlight ? "bg-runtime text-primary-foreground" : "border border-border hover:bg-graphite"
                }`}
              >
                {t.cta}
              </Link>
            </div>
          ))}
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          <Panel title="Platform fees">
            <p className="text-sm text-muted-foreground">
              Charged per plan for gateways, retention, improvement and assurance capability. Internal FORTUNE tenants
              are billed at $0.
            </p>
          </Panel>
          <Panel title="BYOK">
            <p className="text-sm text-muted-foreground">
              Bring your own provider keys. Gateway records consumption and cost without touching provider billing.
            </p>
          </Panel>
          <Panel title="Gateway-managed">
            <p className="text-sm text-muted-foreground">
              Gateway holds provider credentials and passes through metered provider cost alongside the platform fee.
            </p>
          </Panel>
        </div>

        <Panel title="Founder" className="mt-6">
          <p className="text-sm text-muted-foreground">
            A limited founder tier exists for early design partners: Pro capability, Assure preview access and direct
            input into the improvement and assurance roadmap.
          </p>
        </Panel>
      </main>
    </div>
  );
}
