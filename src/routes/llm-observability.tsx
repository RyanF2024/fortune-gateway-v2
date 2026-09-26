import { createFileRoute, Link } from "@tanstack/react-router";
import { DataTable, Panel, SectionHeading, StatusCapsule } from "@/components/gateway/primitives";

export const Route = createFileRoute("/llm-observability")({
  staticData: { sitemap: true },
  head: () => ({
    links: [{ rel: "canonical", href: "https://fortune-gateway-app.lovable.app/llm-observability" }],
    meta: [
      { title: "LLM observability — FORTUNE//GATEWAY" },
      {
        name: "description",
        content:
          "LLM observability for production AI: every request traced end to end — authorisation, routing, context, model, per-call cost, latency and outcome. One control plane for every model you run.",
      },
      { property: "og:title", content: "LLM observability — FORTUNE//GATEWAY" },
      {
        property: "og:description",
        content: "Trace every AI request end to end: context, model, cost, latency and outcome.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://fortune-gateway-app.lovable.app/llm-observability" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LlmObservability,
});

const recorded = [
  {
    title: "FULL TRACES",
    body: "Every stage of every request is recorded: who authorised it, which policy routed it, what context it received, which model answered, and whether it stayed inside its behavioural contract.",
  },
  {
    title: "COST",
    body: "Provider cost is captured per request, then rolled up per application, per model and per successful task — so you always know where the money went.",
  },
  {
    title: "LATENCY",
    body: "Total request time and stage-by-stage breakdowns. Slow or degraded requests are flagged against the same trace, so you can see why, not just that.",
  },
  {
    title: "OUTCOMES & ERRORS",
    body: "Success, degraded and blocked outcomes are recorded with the full request context that produced them — an error without its trace is just noise.",
  },
];

const traceColumns = ["execution", "app", "model", "latency", "cost", "outcome"];
const traceRows: string[][] = [
  ["exe_7f31c0a9", "fortune-desk", "claude-sonnet", "1.94s", "$0.081", "success"],
  ["exe_7f31c0a4", "fortune-ledger", "gpt-6-astra", "2.41s", "$0.114", "success"],
  ["exe_7f31c09f", "fortune-desk", "gemini-flash", "0.62s", "$0.004", "success"],
  ["exe_7f31c09a", "fortune-atlas", "claude-sonnet", "3.88s", "$0.142", "degraded"],
  ["exe_7f31c095", "fortune-ledger", "qwen-max", "1.10s", "$0.012", "blocked"],
];

function LlmObservability() {
  return (
    <div className="min-h-screen bg-void">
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

      <section className="grid-field border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <div className="rule-heading text-runtime">llm observability</div>
          <h1 className="mt-6 max-w-3xl text-4xl leading-[1.05] font-medium tracking-tight sm:text-6xl">
            Every AI request,
            <br />
            <span className="text-muted-foreground">recorded end to end.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-muted-foreground">
            Gateway sits between your AI applications and the models they use. Because every request passes through
            it, observation is built in: full traces, per-call cost, latency breakdowns, outcomes and errors — on one
            control plane, across every provider.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/app"
              className="rounded-sm bg-runtime px-5 py-3 font-mono text-[11px] tracking-[0.16em] text-primary-foreground uppercase transition-opacity hover:opacity-90"
            >
              Build your gateway →
            </Link>
            <Link
              to="/pricing"
              className="rounded-sm border border-border px-5 py-3 font-mono text-[11px] tracking-[0.16em] uppercase transition-colors hover:bg-graphite"
            >
              See pricing
            </Link>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHeading
            eyebrow="what gets recorded"
            title="Observation is not a dashboard bolted on."
            subtitle="Gateway records at the execution layer, where the request actually runs — not by scraping logs after the fact."
          />
          <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {recorded.map((r) => (
              <div key={r.title} className="panel p-5">
                <StatusCapsule tone="context">{r.title}</StatusCapsule>
                <p className="mt-4 text-sm text-muted-foreground">{r.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHeading
            eyebrow="traces"
            title="One row per execution. One click to the full trace."
            subtitle="Each execution carries its cost, latency and outcome. Blocked and degraded runs sit next to successful ones so nothing hides."
          />
          <div className="mt-10">
            <DataTable columns={traceColumns} rows={traceRows} />
            <p className="mono-label mt-3">demo environment — sample executions</p>
            <Link to="/llm-dashboard" className="mt-4 inline-block font-mono text-[11px] tracking-[0.14em] text-runtime uppercase">
              Open the live LLM dashboard →
            </Link>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
          <SectionHeading
            eyebrow="from observing to improving"
            title="Traces are the input. Improvement is the output."
            subtitle="Observation feeds Gateway's improvement loop: experience → diagnosis → candidate → experiment → evaluation. What you can see, you can fix — and prove the fix worked."
          />
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            <Panel title="DIAGNOSE">
              <p className="text-sm text-muted-foreground">
                Drift down to the exact stage, policy or model that caused a degradation — with the request context
                attached.
              </p>
            </Panel>
            <Panel title="MEASURE">
              <p className="text-sm text-muted-foreground">
                Cost per successful task, latency percentiles and outcome rates stay comparable across models and
                providers.
              </p>
            </Panel>
            <Panel title="PROVE">
              <p className="text-sm text-muted-foreground">
                Assurance runs replay observed behaviour against behavioural contracts, so regression is caught before
                your users see it.
              </p>
            </Panel>
          </div>
          <div className="mt-10">
            <Link
              to="/app"
              className="inline-block rounded-sm bg-runtime px-5 py-3 font-mono text-[11px] tracking-[0.16em] text-primary-foreground uppercase transition-opacity hover:opacity-90"
            >
              Build your gateway →
            </Link>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-10 sm:px-6">
        <div className="font-mono text-xs tracking-[0.22em]">
          FORTUNE<span className="text-runtime">//</span>GATEWAY
        </div>
        <p className="mono-label">Execute. Observe. Improve. Assure.</p>
        <div className="flex gap-6">
          <Link to="/" className="mono-label hover:text-foreground">
            Home
          </Link>
          <Link to="/pricing" className="mono-label hover:text-foreground">
            Pricing
          </Link>
        </div>
      </footer>
    </div>
  );
}
