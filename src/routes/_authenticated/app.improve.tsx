import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { lineage, toneClass } from "@/lib/gateway-data";

export const Route = createFileRoute("/_authenticated/app/improve")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Why did it change? — FORTUNE//GATEWAY" },
      { name: "description", content: "Full improvement lineage: observation, diagnosis, candidate, experiment, evaluation, acceptance and deployment." },
      { property: "og:title", content: "Why did it change? — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Every production version traced back to the evidence that justified it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Improve,
});

function Improve() {
  return (
    <AppShell title="Why did it change?" subtitle="Improvement lineage for production version v27 · agent desk-triage">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="candidates" value="03" note="open" tone="improve" />
        <Metric label="experiments" value="02" note="running" tone="improve" />
        <Metric label="quality delta" value="+5.6%" note="v26 → v27" tone="verified" />
        <Metric label="rollbacks" value="00" note="last 90d" tone="verified" />
      </div>

      <Panel title="Lineage · version 27" className="mt-6">
        <ol>
          {lineage.map((step, i) => {
            const t = toneClass[step.tone];
            return (
              <li key={step.stage} className="relative pl-7">
                {i < lineage.length - 1 ? (
                  <span className={`absolute top-4 bottom-0 left-[5px] w-px ${t.fill} opacity-60`} />
                ) : null}
                <span className={`absolute top-2.5 left-0 h-[11px] w-[11px] rounded-full ${t.fill}`} />
                <div className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <span className={`font-mono text-[11px] tracking-[0.18em] ${t.text}`}>{step.stage}</span>
                  <span className="text-xs text-muted-foreground">{step.note}</span>
                  <span className="mono-label">{step.actor}</span>
                </div>
              </li>
            );
          })}
        </ol>
      </Panel>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Acceptance gates">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="mono-label">performance evaluation</span>
              <StatusCapsule tone="verified">passed</StatusCapsule>
            </div>
            <div className="flex items-center justify-between">
              <span className="mono-label">assurance evaluation</span>
              <StatusCapsule tone="verified">passed</StatusCapsule>
            </div>
            <div className="flex items-center justify-between">
              <span className="mono-label">human approval</span>
              <StatusCapsule tone="verified">recorded</StatusCapsule>
            </div>
            <p className="pt-2 text-xs text-muted-foreground">
              No agent may be the sole judge of its own improvement. Performance and assurance evaluators are
              independent, and assurance evaluators are protected surfaces.
            </p>
          </div>
        </Panel>

        <Panel title="Candidate #184">
          <dl className="space-y-2">
            {[
              ["Origin", "diagnosis_dg_0912"],
              ["Change", "retrieval budget 12 → 7 chunks"],
              ["Evidence", "1,204 executions · rising retry rate"],
              ["Experiment", "shadow n=2,400"],
              ["Performance", "0.89 → 0.94"],
              ["Assurance", "412 threat cases · 0 violations"],
              ["Parent version", "v26"],
              ["Child version", "v27"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-3">
                <dt className="mono-label">{k}</dt>
                <dd className="font-mono text-xs">{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </AppShell>
  );
}
