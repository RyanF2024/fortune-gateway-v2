import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { DataTable, Panel, SectionHeading, StatusCapsule } from "@/components/gateway/primitives";

const URL = "https://fortune-gateway-app.lovable.app/llm-dashboard";
const TITLE = "Live LLM dashboard — traces, cost & latency | FORTUNE//GATEWAY";
const DESC =
  "A public LLM observability dashboard: watch live traces, per-request cost and latency percentiles for any deployment — no sign-in needed. Demo data.";

export const Route = createFileRoute("/llm-dashboard")({
  staticData: { sitemap: true },
  head: () => ({
    links: [{ rel: "canonical", href: URL }],
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { property: "og:url", content: URL },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LlmDashboard,
});

type Deployment = { id: string; name: string; models: string[]; baseLatency: number; baseCost: number; errorRate: number };

const DEPLOYMENTS: Deployment[] = [
  { id: "dep_desk", name: "fortune-desk · canary 10%", models: ["claude-sonnet", "gemini-flash"], baseLatency: 1400, baseCost: 0.05, errorRate: 0.02 },
  { id: "dep_ledger", name: "fortune-ledger · full", models: ["gpt-6-astra", "qwen-max"], baseLatency: 2100, baseCost: 0.09, errorRate: 0.04 },
  { id: "dep_atlas", name: "fortune-atlas · canary 25%", models: ["claude-sonnet", "gpt-6-astra"], baseLatency: 2900, baseCost: 0.12, errorRate: 0.07 },
];

type Trace = { id: string; model: string; latency: number; cost: number; tokens: number; outcome: "success" | "degraded" | "blocked"; t: number };

// Deterministic generator so server and first client render match.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function makeTrace(d: Deployment, r: () => number, n: number): Trace {
  const latency = Math.round(d.baseLatency * (0.4 + r() * 1.3));
  const x = r();
  const outcome = x < d.errorRate ? "blocked" : x < d.errorRate * 2.5 || latency > d.baseLatency * 1.5 ? "degraded" : "success";
  const tokens = Math.round(400 + r() * 2600);
  return {
    id: `exe_${(0x7f31c000 + n).toString(16)}`,
    model: d.models[Math.floor(r() * d.models.length)] ?? d.models[0]!,
    latency,
    cost: +(d.baseCost * (tokens / 1600)).toFixed(4),
    tokens,
    outcome,
    t: n,
  };
}

function seedTraces(d: Deployment, seed: number) {
  const r = rng(seed);
  return Array.from({ length: 40 }, (_, i) => makeTrace(d, r, i));
}

function pct(values: number[], p: number) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
}

function LlmDashboard() {
  const [depId, setDepId] = useState(DEPLOYMENTS[0]!.id);
  const dep = DEPLOYMENTS.find((d) => d.id === depId) ?? DEPLOYMENTS[0]!;
  const seed = DEPLOYMENTS.indexOf(dep) + 7;
  const [traces, setTraces] = useState<Trace[]>(() => seedTraces(dep, seed));
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setTraces(seedTraces(dep, seed));
  }, [depId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (paused) return;
    const r = rng(Date.now());
    const id = setInterval(() => {
      setTraces((prev) => [...prev.slice(-59), makeTrace(dep, r, (prev.at(-1)?.t ?? 0) + 1)]);
    }, 1500);
    return () => clearInterval(id);
  }, [dep, paused]);

  const stats = useMemo(() => {
    const lat = traces.map((t) => t.latency);
    const cost = traces.reduce((a, t) => a + t.cost, 0);
    const ok = traces.filter((t) => t.outcome === "success").length;
    return {
      p50: pct(lat, 50),
      p95: pct(lat, 95),
      cost,
      perSuccess: ok ? cost / ok : 0,
      errorRate: traces.length ? (traces.filter((t) => t.outcome === "blocked").length / traces.length) * 100 : 0,
    };
  }, [traces]);

  const recent = traces.slice(-12).reverse();
  const maxLat = Math.max(...traces.map((t) => t.latency), 1);

  return (
    <div className="min-h-screen bg-void">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link to="/" className="font-mono text-xs tracking-[0.22em]">
            FORTUNE<span className="text-runtime">//</span>GATEWAY
          </Link>
          <Link to="/llm-observability" className="mono-label hover:text-foreground">
            How observability works →
          </Link>
        </div>
      </header>

      <section className="grid-field border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <div className="rule-heading text-runtime">live llm dashboard</div>
          <h1 className="mt-5 max-w-3xl text-3xl leading-[1.05] font-medium tracking-tight sm:text-5xl">
            Traces, cost and latency — live, for any deployment.
          </h1>
          <p className="mt-4 max-w-2xl text-muted-foreground">
            This is what LLM observability looks like on Gateway. Pick a deployment and watch requests stream in with
            their model, latency, token count, cost and outcome.
          </p>
          <div className="mt-4">
            <StatusCapsule tone="attention">demo environment — sample data, not real customer traffic</StatusCapsule>
          </div>
        </div>
      </section>

      <section className="border-b border-border">
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            {DEPLOYMENTS.map((d) => (
              <button
                key={d.id}
                onClick={() => setDepId(d.id)}
                className={`rounded-sm border px-3 py-1.5 font-mono text-[11px] tracking-[0.1em] ${
                  d.id === depId ? "border-runtime bg-runtime/10 text-runtime" : "border-border text-muted-foreground hover:bg-graphite"
                }`}
              >
                {d.name}
              </button>
            ))}
            <button
              onClick={() => setPaused((p) => !p)}
              className="ml-auto rounded-sm border border-border px-3 py-1.5 font-mono text-[11px] tracking-[0.1em] uppercase hover:bg-graphite"
            >
              {paused ? "▶ resume" : "❚❚ pause"}
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ["p50 latency", `${(stats.p50 / 1000).toFixed(2)}s`],
              ["p95 latency", `${(stats.p95 / 1000).toFixed(2)}s`],
              ["cost (window)", `$${stats.cost.toFixed(3)}`],
              ["cost / success", `$${stats.perSuccess.toFixed(4)}`],
              ["blocked rate", `${stats.errorRate.toFixed(1)}%`],
            ].map(([k, v]) => (
              <div key={k} className="panel p-4">
                <div className="mono-label">{k}</div>
                <div className="mt-2 font-mono text-2xl tabular-nums">{v}</div>
              </div>
            ))}
          </div>

          <Panel title={`LATENCY — LAST ${traces.length} REQUESTS`}>
            <div className="flex h-32 items-end gap-[3px]" aria-label="Latency per request chart">
              {traces.map((t) => (
                <div
                  key={t.id}
                  title={`${t.id} · ${t.latency}ms`}
                  className={`flex-1 rounded-t-[1px] ${
                    t.outcome === "blocked" ? "bg-blocked" : t.outcome === "degraded" ? "bg-attention" : "bg-runtime/70"
                  }`}
                  style={{ height: `${(t.latency / maxLat) * 100}%` }}
                />
              ))}
            </div>
          </Panel>

          <div>
            <SectionHeading eyebrow="live traces" title="Newest requests first" />
            <div className="mt-4">
              <DataTable
                columns={["execution", "model", "tokens", "latency", "cost", "outcome"]}
                rows={recent.map((t) => [
                  t.id,
                  t.model,
                  String(t.tokens),
                  `${(t.latency / 1000).toFixed(2)}s`,
                  `$${t.cost.toFixed(4)}`,
                  t.outcome,
                ])}
              />
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-12 sm:px-6">
          <p className="max-w-xl text-muted-foreground">
            Want this for your own models? Your real dashboards stay private to your account.
          </p>
          <Link
            to="/app"
            className="rounded-sm bg-runtime px-5 py-3 font-mono text-[11px] tracking-[0.16em] text-primary-foreground uppercase hover:opacity-90"
          >
            Build your gateway →
          </Link>
        </div>
      </section>
    </div>
  );
}
