// Read-only playbook views: summary, version diff and run history.
import { Link } from "@tanstack/react-router";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import type { PbConfig, PbStepResult } from "@/lib/playbooks/types";
import { fmtMs, fmtUsd } from "@/lib/runtime-queries";

export const when = (t: string | null) => (t ? new Date(t).toLocaleString() : "—");

type RunRow = { id: string; created_at: string; playbook_version_id: string; agent_id: string | null; status: string; evaluation_summary: unknown; cost: number; latency_ms: number; step_results: unknown };

export function RunHistory({ runs, versions, agents }: { runs: RunRow[]; versions: { id: string; version_number: number }[]; agents: { id: string; name: string }[] }) {
  const d = { runs, versions, linkedAgents: agents };
  return (
        <Panel title="Run history" bodyClassName="p-0 sm:p-0">
      {d.runs.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No runs yet.</p> : (
        <DataTable
          columns={["when", "version", "agent", "status", "checks", "cost", "time", "steps"]}
          rows={d.runs.map((r) => {
            const ev = r.evaluation_summary as any;
            const steps = (r.step_results as PbStepResult[]) ?? [];
            return [
              when(r.created_at),
              `v${d.versions.find((v) => v.id === r.playbook_version_id)?.version_number ?? "?"}`,
              d.linkedAgents.find((a) => a.id === r.agent_id)?.name ?? (r.agent_id ? "unlinked agent" : "—"),
              <StatusCapsule key="s" tone={r.status === "COMPLETED" ? "verified" : r.status === "RUNNING" ? "runtime" : "blocked"}>{r.status.toLowerCase()}</StatusCapsule>,
              ev?.total ? `${ev.passed_count}/${ev.total}${ev.passed ? "" : " ✗"}` : "—",
              fmtUsd(Number(r.cost)),
              fmtMs(r.latency_ms),
              <span key="t" className="flex flex-wrap gap-2">{steps.map((s) => s.ai_task_id ? <Link key={s.step_id} to="/app/runs/$id" params={{ id: s.ai_task_id }} className="text-runtime hover:underline">{s.name.slice(0, 18)}</Link> : <span key={s.step_id}>{s.name.slice(0, 18)} ({s.status.toLowerCase()})</span>)}</span>,
            ];
          })}
        />
      )}
    </Panel>
  );
}

export function Summary({ cfg }: { cfg: PbConfig }) {
  return (
    <div className="space-y-3 text-sm">
      {cfg.inputs.length ? <p><span className="mono-label mr-2">needs</span>{cfg.inputs.map((i) => i.label || i.name).join(", ")}</p> : null}
      <ol className="space-y-1">{cfg.steps.filter((s) => s.enabled).map((s, i) => <li key={s.id}><span className="mr-2 font-mono text-runtime">{String(i + 1).padStart(2, "0")}</span>{s.name}<span className="ml-2 text-muted-foreground">{s.model === "auto" ? "" : s.model}</span></li>)}</ol>
      {cfg.output.format ? <p><span className="mono-label mr-2">produces</span>{cfg.output.format}</p> : null}
      {cfg.evaluations.length ? <p><span className="mono-label mr-2">checked by</span>{cfg.evaluations.length} rules</p> : null}
    </div>
  );
}

export function Diff({ a, b, onClose }: { a: { label: string; purpose: string; cfg: PbConfig }; b: { label: string; purpose: string; cfg: PbConfig }; onClose: () => void }) {
  const lines = (x: { purpose: string; cfg: PbConfig }) => [
    `Purpose: ${x.purpose}`,
    ...x.cfg.inputs.map((i) => `Input ${i.name} (${i.type}${i.required ? ", required" : ""})`),
    ...x.cfg.steps.map((s, i) => `Step ${i + 1}: ${s.name} [${s.type}, ${s.model}${s.enabled ? "" : ", disabled"}] — ${s.instruction}`),
    `Output: ${x.cfg.output.format}`,
    ...x.cfg.evaluations.map((e) => `Check: ${e.type} ${e.value}${e.required ? " (required)" : ""}`),
    ...(x.cfg.constraints ? [`Constraints: ${x.cfg.constraints}`] : []),
  ];
  const la = lines(a); const lb = lines(b);
  return (
    <Panel title={`Changes: ${a.label} → ${b.label}`} action={<button className="mono-label" onClick={onClose}>close</button>}>
      <div className="grid gap-4 md:grid-cols-2">
        {[{ t: a.label, l: la, o: lb, tone: "text-blocked" }, { t: b.label, l: lb, o: la, tone: "text-verified" }].map((c) => (
          <div key={c.t}>
            <div className="mono-label mb-2">{c.t}</div>
            <ul className="space-y-1 text-sm">{c.l.map((x, i) => <li key={i} className={c.o.includes(x) ? "text-muted-foreground" : c.tone}>{c.o.includes(x) ? "" : c.tone === "text-verified" ? "+ " : "− "}{x}</li>)}</ul>
          </div>
        ))}
      </div>
    </Panel>
  );
}
