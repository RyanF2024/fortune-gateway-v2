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
      { title: "FORTUNE//GATEWAY — Turn AI intent into efficient execution" },
      {
        name: "description",
        content:
          "Tell Gateway what you need done. It plans the work, runs it through the right models and tools, measures the result and finds ways to make it cheaper and better.",
      },
      { property: "og:title", content: "FORTUNE//GATEWAY — From objective to outcome" },
      {
        property: "og:description",
        content: "The execution layer between AI intent and AI outcome: objective, plan, run, result, insight.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://fortune-gateway-app.lovable.app/" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const flow = [
  { n: "01", title: "Define", body: "Tell Gateway what you want accomplished." },
  { n: "02", title: "Structure", body: "Gateway turns the objective into a plan you can read and edit." },
  { n: "03", title: "Run", body: "Gateway handles the execution: models, context and tools." },
  { n: "04", title: "Improve", body: "Gateway measures the run and shows how to make it more efficient." },
];

const pillars = [
  { eyebrow: "execution", title: "Gateway handles the work between intention and output.", body: "Models, context, tools and execution paths are selected according to the work. You focus on the result.", points: ["Deterministic routing, retries and backup models", "Bring your own provider keys, or use ours", "Every run recorded end to end"] },
  { eyebrow: "optimization", title: "AI work should become more efficient over time.", body: "Review the opportunity. Improve the workflow. Run it again.", points: ["unnecessary context", "repeated work", "inefficient execution paths", "excessive tool calls", "avoidable cost"] },
  { eyebrow: "control", title: "AI execution needs boundaries.", body: "As AI systems become more autonomous, Gateway keeps execution observable, controllable and auditable.", points: ["Changes are checked before they go live", "Nobody approves their own change", "Signed, time-limited go-live permissions", "A permanent audit trail"] },
  { eyebrow: "intelligence", title: "Know what your AI work is actually costing.", body: "Cost per run, per model and per objective, with waste shown alongside the evidence.", points: ["Spend by provider, model, application and agent", "Confirmed waste kept apart from estimated savings", "Soft budgets with alerts at 70, 85 and 100%"] },
];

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
            to="/start"
            className="rounded-sm border border-runtime/60 bg-runtime/10 px-3 py-1.5 font-mono text-[11px] tracking-[0.14em] text-runtime uppercase transition-colors hover:bg-runtime/20"
          >
            Try Gateway free →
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
          {[...links, { label: "Sign in", to: "/app" }, { label: "Start free", to: "/start" }].map((l) => (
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
          <div className="rule-heading text-runtime">the execution layer between AI intent and AI outcome</div>
          <h1 className="mt-6 max-w-4xl text-4xl leading-[1.05] font-medium tracking-tight sm:text-6xl">
            Turn AI intent
            <br />
            <span className="text-muted-foreground">into efficient execution.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
            Tell Gateway what you need done. It turns your objective into structured work, runs it through the right
            models and tools, measures the result, and finds ways to make the process better and more efficient.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/start"
              className="rounded-sm bg-runtime px-5 py-3 font-mono text-[11px] tracking-[0.16em] text-primary-foreground uppercase transition-opacity hover:opacity-90"
            >
              Try Gateway free →
            </Link>
            <a
              href="#how"
              className="rounded-sm border border-border px-5 py-3 font-mono text-[11px] tracking-[0.16em] uppercase transition-colors hover:bg-graphite"
            >
              See how it works
            </a>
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

      <section id="how" className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHeading eyebrow="how it works" title="From objective to outcome." />
          <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {flow.map((f) => (
              <div key={f.n} className="panel h-full p-5">
                <div className="font-mono text-sm text-runtime">{f.n}</div>
                <h3 className="mt-3 text-lg font-medium">{f.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {pillars.map((p) => (
        <section key={p.eyebrow} className="border-b border-border">
          <div className="mx-auto grid max-w-7xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-2">
            <SectionHeading eyebrow={p.eyebrow} title={p.title} subtitle={p.body} />
            <ul className="space-y-2 self-center">
              {p.points.map((x) => (
                <li key={x} className="border-l border-border pl-3 font-mono text-sm text-muted-foreground">{x}</li>
              ))}
            </ul>
          </div>
        </section>
      ))}

      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <div className="panel p-6">
            <StatusCapsule tone="attention">coming later</StatusCapsule>
            <h2 className="mt-4 text-2xl font-medium tracking-tight">Stop starting from scratch.</h2>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Gateway is designed to turn repeatable AI work into reusable execution systems. Today you can save and rerun
              any piece of work; reusable Playbooks will build on that.
            </p>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-20 sm:px-6 lg:grid-cols-2">
          <div>
            <SectionHeading
              eyebrow="interactive"
              title="Watch a piece of work travel through Gateway"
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
        <p className="mono-label">Objective. Plan. Run. Result. Insight.</p>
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
