import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { GatewayFabric } from "@/components/gateway/GatewayFabric";
import { RequestSimulator } from "@/components/gateway/RequestSimulator";
import { Panel, SectionHeading, StatusCapsule } from "@/components/gateway/primitives";
import { publicTelemetry } from "@/lib/gateway-data";
import { PLANS } from "@/lib/plans";

const pricingTiers = PLANS.filter((p) => p.public).map((p) => ({ ...p, highlight: p.code === "PRO" }));

export const Route = createFileRoute("/")({
  staticData: { sitemap: true },
  head: () => ({
    links: [{ rel: "canonical", href: "https://fortune-gateway-app.lovable.app/" }],
    meta: [
      { title: "FORTUNE//GATEWAY — AI execution, intelligence, improvement and assurance" },
      {
        name: "description",
        content:
          "One controlled layer for model routing, context, tools, cost, evaluation, improvement and assurance. Your AI is already making decisions — now make them observable.",
      },
      { property: "og:title", content: "FORTUNE//GATEWAY — Make your AI legible" },
      {
        property: "og:description",
        content: "Execute. Observe. Improve. Assure. The control plane between your AI applications and the models they use.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://fortune-gateway-app.lovable.app/" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const planes = [
  { name: "RUNTIME", line: "Make AI execute.", body: "Models, routing, context, tools and agents.", tone: "runtime" as const },
  { name: "OBSERVATION", line: "Know what happened.", body: "Traces, costs, latency, outcomes and errors.", tone: "context" as const },
  { name: "IMPROVEMENT", line: "Make it measurably better.", body: "Experience → diagnosis → candidate → experiment → evaluation.", tone: "improve" as const },
  { name: "ASSURANCE", line: "Make sure it stays inside the lines.", body: "Behavioural contracts, threat testing, policy and regression.", tone: "verified" as const },
];

const problems = [
  {
    title: "MODEL COMPLEXITY",
    body: "GPT / Claude / Gemini / Qwen / Mistral",
    question: "Which model should handle this request?",
  },
  {
    title: "CONTEXT COMPLEXITY",
    body: "Request → Retrieval → Documents → Memory → Tools → Prompt",
    question: "How much of that context was actually useful?",
  },
  {
    title: "AGENT COMPLEXITY",
    body: "Agent → Tool → Action",
    question: "What exactly happened — and can you prove it?",
  },
];

function Nav() {
  const [open, setOpen] = useState(false);
  const links = [
    { label: "Product", to: "/app" },
    { label: "Developers", to: "/app/runtime" },
    { label: "Pricing", to: "/pricing" },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-void/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
        <Link to="/" className="font-mono text-xs tracking-[0.22em]">
          FORTUNE<span className="text-runtime">//</span>GATEWAY
        </Link>
        <nav className="hidden items-center gap-6 md:flex">
          {links.map((l) => (
            <Link key={l.to} to={l.to} className="mono-label hover:text-foreground">
              {l.label}
            </Link>
          ))}
          <Link to="/app" className="mono-label hover:text-foreground">
            Sign in
          </Link>
          <Link
            to="/app"
            className="rounded-sm border border-runtime/60 bg-runtime/10 px-3 py-1.5 font-mono text-[11px] tracking-[0.14em] text-runtime uppercase transition-colors hover:bg-runtime/20"
          >
            Build your gateway →
          </Link>
        </nav>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="mono-label md:hidden"
          aria-expanded={open}
        >
          {open ? "close" : "menu"}
        </button>
      </div>
      {open ? (
        <div className="border-t border-border bg-void px-6 py-6 md:hidden">
          {[...links, { label: "Sign in", to: "/app" }].map((l) => (
            <Link
              key={l.label}
              to={l.to}
              onClick={() => setOpen(false)}
              className="block py-3 font-mono text-lg tracking-[0.12em] uppercase"
            >
              {l.label}
            </Link>
          ))}
        </div>
      ) : null}
    </header>
  );
}

function Landing() {
  return (
    <div className="min-h-screen bg-void">
      <Nav />

      <section className="grid-field border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:py-28">
          <div className="rule-heading text-runtime">AI execution / intelligence / improvement / assurance</div>
          <h1 className="mt-6 max-w-4xl text-4xl leading-[1.05] font-medium tracking-tight sm:text-6xl">
            Your AI is already making decisions.
            <br />
            <span className="text-muted-foreground">Now make them observable.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
            FORTUNE//GATEWAY gives AI applications one controlled layer for model routing, context, tools, cost,
            evaluation, improvement and assurance.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/app"
              className="rounded-sm bg-runtime px-5 py-3 font-mono text-[11px] tracking-[0.16em] text-primary-foreground uppercase transition-opacity hover:opacity-90"
            >
              Build your gateway →
            </Link>
            <Link
              to="/app"
              className="rounded-sm border border-border px-5 py-3 font-mono text-[11px] tracking-[0.16em] uppercase transition-colors hover:bg-graphite"
            >
              Explore control tower
            </Link>
          </div>

          <GatewayFabric className="mt-12" />

          <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3 border border-border bg-obsidian px-4 py-3">
            <StatusCapsule tone="attention" pulse>
              gateway demo
            </StatusCapsule>
            {publicTelemetry.map((t) => (
              <div key={t.label} className="flex items-baseline gap-2">
                <span className="font-mono text-sm">{t.value}</span>
                <span className="mono-label">{t.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHeading eyebrow="the problem" title={<>AI got smarter.<br />The infrastructure didn't.</>} />
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {problems.map((p) => (
              <Panel key={p.title} title={p.title}>
                <p className="font-mono text-xs text-muted-foreground">{p.body}</p>
                <p className="mt-4 text-sm">{p.question}</p>
              </Panel>
            ))}
          </div>
          <p className="mt-8 font-mono text-sm tracking-[0.08em] text-runtime uppercase">
            Gateway puts the whole execution chain under one roof.
          </p>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHeading eyebrow="architecture" title="One gateway. Four control planes." />
          <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {planes.map((p) => {
              const card = (
                <div className="panel h-full p-5">
                  <StatusCapsule tone={p.tone}>{p.name}</StatusCapsule>
                  <h3 className="mt-4 text-lg font-medium">{p.line}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{p.body}</p>
                  {p.name === "OBSERVATION" ? (
                    <p className="mt-3 font-mono text-[11px] tracking-[0.14em] text-runtime uppercase">
                      LLM observability →
                    </p>
                  ) : null}
                </div>
              );
              return p.name === "OBSERVATION" ? (
                <Link key={p.name} to="/llm-observability" className="block">
                  {card}
                </Link>
              ) : (
                <div key={p.name}>{card}</div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <SectionHeading
              eyebrow="interactive"
              title="Watch a request travel through Gateway"
              subtitle="Every stage is recorded: who authorised it, which policy routed it, what context it received, which model answered, what it cost, and whether it stayed inside its behavioural contract."
            />
            <div className="mt-8 space-y-3">
              {["Every AI request has a price.", "Gateway tells you where the money went."].map((line) => (
                <p key={line} className="font-mono text-sm text-muted-foreground">
                  {line}
                </p>
              ))}
            </div>
          </div>
          <RequestSimulator />
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHeading
            eyebrow="pricing"
            title="Priced by control, not by curiosity."
            subtitle="Internal FORTUNE tenants pay $0 platform fees while still recording real provider consumption."
          />
          <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {pricingTiers.map((t) => (
              <div
                key={t.name}
                className={`panel flex flex-col p-5 ${t.highlight ? "border-runtime/60" : ""}`}
              >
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
                  to="/pricing"
                  className={`mt-5 rounded-sm px-3 py-2 text-center font-mono text-[11px] tracking-[0.14em] uppercase ${
                    t.highlight
                      ? "bg-runtime text-primary-foreground"
                      : "border border-border hover:bg-graphite"
                  }`}
                >
                  {t.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-10 sm:px-6">
        <div className="font-mono text-xs tracking-[0.22em]">
          FORTUNE<span className="text-runtime">//</span>GATEWAY
        </div>
        <p className="mono-label">Execute. Observe. Improve. Assure.</p>
        <div className="flex gap-6">
          <Link to="/llm-observability" className="mono-label hover:text-foreground">
            LLM observability
          </Link>
          <Link to="/llm-dashboard" className="mono-label hover:text-foreground">
            Live dashboard
          </Link>
          <Link to="/pricing" className="mono-label hover:text-foreground">
            Pricing
          </Link>
        </div>
      </footer>
    </div>
  );
}
