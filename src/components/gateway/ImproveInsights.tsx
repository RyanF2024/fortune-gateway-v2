import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { fmtUsd } from "@/lib/runtime-queries";
import type { ChangeExplanation, Diagnosis, Experience } from "@/lib/improve/diagnose";

const sevTone = (s: Diagnosis["severity"]) => (s === "high" ? "blocked" : s === "warn" ? "attention" : "runtime") as any;

export function DiagnosesPanel({ diagnoses, label }: { diagnoses: Diagnosis[]; label: (versionId: string) => string }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Panel title={`Automatic diagnoses (${diagnoses.length})`} className="mt-6">
      {diagnoses.length === 0 ? <p className="text-sm text-muted-foreground">No problems found by the fixed rules (failure clusters, cost per success, excess context, slow answers, low feedback). Rules need at least 3 runs or ratings per version.</p> : (
        <ul className="divide-y divide-border">
          {diagnoses.map((d) => (
            <li key={d.id} className="py-3">
              <button className="flex w-full flex-wrap items-center gap-2 text-left" onClick={() => setOpen(open === d.id ? null : d.id)}>
                <StatusCapsule tone={sevTone(d.severity)}>{d.severity.toUpperCase()}</StatusCapsule>
                <span className="mono-label">{d.rule} · {label(d.versionId)}</span>
                <span className="text-sm">{d.title}</span>
              </button>
              {open === d.id && (
                <div className="mt-2 space-y-2 pl-2">
                  <div className="mono-label">possible causes</div>
                  <ul className="space-y-1">{d.hypotheses.map((h, i) => (
                    <li key={i} className="text-xs"><span className="font-mono text-muted-foreground">[{h.confidence}]</span> {h.text} <span className="text-muted-foreground">— {h.evidence}</span></li>
                  ))}</ul>
                  <div className="flex flex-wrap gap-2">{d.taskIds.slice(0, 12).map((id) => (
                    <Link key={id} to="/app/runs/$id" params={{ id }} className="font-mono text-[11px] text-runtime hover:underline">{id.slice(0, 8)}</Link>
                  ))}{d.taskIds.length > 12 && <span className="mono-label">+{d.taskIds.length - 12} more</span>}</div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Diagnoses are worked out by fixed rules from runs and feedback — no AI decides them. They suggest where to look; nothing changes automatically.</p>
    </Panel>
  );
}

export function ExperiencesPanel({ items, label }: { items: Experience[]; label: (versionId: string | null) => string }) {
  return (
    <Panel title={`Experiences · last 30 days (${items.length})`} className="mt-6">
      {items.length === 0 ? <p className="text-sm text-muted-foreground">No failures, slow runs or feedback on agent runs yet. Rate a run on its detail page, or send feedback from your app.</p> : (
        <ol className="space-y-1">{items.slice(0, 40).map((e) => (
          <li key={e.id} className="grid grid-cols-[9rem_10rem_6rem_1fr] gap-2 font-mono text-[11px]">
            <span className="text-muted-foreground">{new Date(e.at).toLocaleString()}</span>
            <span className={e.kind === "POSITIVE_FEEDBACK" ? "text-verified" : e.kind === "SLOW_RUN" ? "text-attention" : "text-blocked"}>{e.kind}</span>
            <span className="text-muted-foreground">{label(e.versionId)}</span>
            <Link to="/app/runs/$id" params={{ id: e.taskId }} className="truncate text-runtime hover:underline">{e.detail}</Link>
          </li>
        ))}</ol>
      )}
    </Panel>
  );
}

export function ChangePanel({ title, x }: { title: string; x: ChangeExplanation | null }) {
  const ms = (v: number | null) => (v == null ? "—" : `${Math.round(v)}ms`);
  const usd = (v: number | null) => (v == null ? "—" : fmtUsd(v));
  const delta = (a: number | null, b: number | null) => (a && b ? ` (${b >= a ? "+" : ""}${Math.round(((b - a) / a) * 100)}%)` : "");
  return (
    <Panel title={title} className="mt-6">
      {!x ? <p className="text-sm text-muted-foreground">This is the first version — there is nothing earlier to compare with.</p> : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div>
            <div className="mono-label">what changed</div>
            {x.settings.length === 0 ? <p className="mt-1 text-xs text-muted-foreground">No settings changed.</p> : (
              <ul className="mt-1 space-y-1">{x.settings.map((s) => <li key={s.field} className="font-mono text-[11px]"><span className="text-muted-foreground">{s.field}:</span> {s.from} → <span className="text-improve">{s.to}</span></li>)}</ul>
            )}
          </div>
          <div>
            <div className="mono-label">cost per run</div>
            <p className="mt-1 font-mono text-sm">{usd(x.cost.from)} → {usd(x.cost.to)}{delta(x.cost.from, x.cost.to)}</p>
            {x.enoughData ? <ul className="mt-1 space-y-1">{x.cost.reasons.map((r, i) => <li key={i} className="text-xs text-muted-foreground">• {r}</li>)}</ul>
              : <p className="mt-1 text-xs text-muted-foreground">Needs runs on both versions to explain.</p>}
            {x.cost.priceEffect != null && x.cost.volumeEffect != null && <p className="mt-1 font-mono text-[11px] text-muted-foreground">price effect {fmtUsd(x.cost.priceEffect)} · token volume effect {fmtUsd(x.cost.volumeEffect)}</p>}
          </div>
          <div>
            <div className="mono-label">avg speed</div>
            <p className="mt-1 font-mono text-sm">{ms(x.speed.from)} → {ms(x.speed.to)}{delta(x.speed.from, x.speed.to)}</p>
            {x.enoughData ? <ul className="mt-1 space-y-1">{x.speed.reasons.map((r, i) => <li key={i} className="text-xs text-muted-foreground">• {r}</li>)}</ul>
              : <p className="mt-1 text-xs text-muted-foreground">Needs runs on both versions to explain.</p>}
          </div>
        </div>
      )}
    </Panel>
  );
}
