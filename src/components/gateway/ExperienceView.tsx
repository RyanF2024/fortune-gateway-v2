import { useId, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { checkRunAgentVersion, checkRunExperienceFreshness, getRunExperience } from "@/lib/experience/experience.functions";
import { Button } from "@/components/ui/button";
import { ShieldCheck } from "lucide-react";
import { AcceptReviewAction } from "./AcceptReviewAction";
import { GROUP_LABEL } from "@/lib/experience/lifecycle";
import { resolveInteraction, validateSpec, validateDisplayBlock, type DecisionMatrixBlock, type MetricGridBlock, type ExperienceSpec } from "@/lib/experience/contracts";

type Block = ExperienceSpec["blocks"][number];
type TableBlock = Extract<Block, { kind: "table" }>;
const tone = (s: string) => (s === "VERIFIED" || s === "SUCCEEDED" || s === "COMPLETED" ? "verified" : s === "MISSING" || s === "FAILED" || s === "UNAVAILABLE" ? "blocked" : "attention");

/** Trusted renderer set. Anything outside it renders a blocked state — never generated code. */
export function ExperienceRenderer({ spec }: { spec: unknown }) {
  const v = validateSpec(spec);
  if (!v.ok) return <Blocked reason={v.reason} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <StatusCapsule tone={tone(v.spec.resultState)}>result {v.spec.resultState}</StatusCapsule>
        <StatusCapsule tone={tone(v.spec.outcomeState)}>outcome {v.spec.outcomeState.replace("_", " ")}</StatusCapsule>
      </div>
      {v.spec.blocks.map((b, i) => <BlockView key={i} block={b} taskId={v.spec.source.id} />)}
    </div>
  );
}

function BlockView({ block, taskId }: { block: Block; taskId: string }) {
  switch (block.kind) {
    case "acceptAction": return <AcceptReviewAction block={block} taskId={taskId} />;
    case "action": return <AssureAction block={block} taskId={taskId} />;
    case "report": return (
      <section aria-label={block.title} className="space-y-2">
        {block.sections.map((s, i) => <div key={i}><h4 className="mono-label">{s.heading}</h4><p className="whitespace-pre-wrap text-sm">{s.body}</p></div>)}
      </section>);
    case "table": return <TableView block={block} />;
    case "decisionMatrix": return <DecisionMatrixView block={block} />;
    case "metricGrid": return <MetricGridView block={block} />;
    case "evidence": return (
      <ul aria-label={block.title} className="space-y-1.5">
        {block.items.map((it, i) => (
          <li key={i} className="grid grid-cols-[9rem_7rem_1fr] gap-2 font-mono text-[11px]">
            <span>{it.label}</span><StatusCapsule tone={tone(it.state)}>{it.state}</StatusCapsule>
            <span className="text-muted-foreground">{it.note}{it.ref && <> · <a className="underline" href={it.ref}>open</a></>}</span>
          </li>))}
      </ul>);
    default: return <Blocked reason="UNKNOWN_RENDERER" />;
  }
}

type EvidenceItem = DecisionMatrixBlock["cells"][number]["evidence"][number];
function EvidenceRefs({ items }: { items: EvidenceItem[] }) {
  if (!items.length) return <p className="text-xs text-muted-foreground">No evidence recorded.</p>;
  return <ul className="mt-2 space-y-2">{items.map((item, i) => <li key={i} className="space-y-1 text-xs">
    <div className="flex flex-wrap items-center gap-2"><StatusCapsule tone={tone(item.state)}>{item.state}</StatusCapsule>
      {item.ref ? <a href={item.ref} className="text-runtime underline underline-offset-2">{item.label}</a> : <span>{item.label}</span>}</div>
    <p className="break-words text-muted-foreground">{item.note}</p>
  </li>)}</ul>;
}

/** Pure bounded display: no selection grants approval and no generated handlers are executed. */
export function DecisionMatrixView({ block }: { block: unknown }) {
  const parsed = validateDisplayBlock("decisionMatrix", block);
  if (!parsed) return <Blocked reason="INVALID_DECISION_MATRIX" />;
  const cells = new Map(parsed.cells.map((cell) => [`${cell.optionKey}:${cell.criterionKey}`, cell]));
  const uid = useId();
  return <section aria-label={parsed.title} className="min-w-0 space-y-3">
    <h3 className="mono-label">{parsed.title}</h3>
    <div className="overflow-x-auto rounded-sm border border-border" role="region" aria-label={`${parsed.title} comparison`} tabIndex={0}>
      <table className="w-full border-collapse text-left text-xs">
        <caption className="sr-only">{parsed.title}</caption>
        <thead><tr><th scope="col" id={`${uid}-crit`} className="min-w-44 border-b border-border p-3 font-medium">Criterion</th>{parsed.options.map((option) => <th key={option.key} scope="col" id={`${uid}-c-${option.key}`} className="min-w-60 max-w-72 break-words border-b border-border p-3 font-medium">{option.label}</th>)}</tr></thead>
        <tbody>{parsed.criteria.map((criterion) => <tr key={criterion.key} className="border-b border-border last:border-0">
          <th scope="row" id={`${uid}-r-${criterion.key}`} abbr={criterion.label} className="max-w-64 p-3 align-top font-normal"><div className="font-medium">{criterion.label}</div>{criterion.critical && <span className="mt-1 inline-block font-mono text-[10px] text-attention">CRITICAL</span>}<p className="mt-2 break-words text-muted-foreground">{criterion.description}</p></th>
          {parsed.options.map((option) => {
            const cell = cells.get(`${option.key}:${criterion.key}`);
            const headers = `${uid}-r-${criterion.key} ${uid}-c-${option.key}`;
            const where = `${criterion.label}${criterion.critical ? " (critical)" : ""}, ${option.label}: `;
            if (!cell) return <td key={option.key} headers={headers} className="p-3 align-top"><span className="sr-only">{where}</span><StatusCapsule tone="attention">UNKNOWN</StatusCapsule></td>;
            return <td key={option.key} headers={headers} className="max-w-72 p-3 align-top"><span className="sr-only">{where}</span><StatusCapsule tone={cell.result === "PASS" ? "verified" : cell.result === "FAIL" ? "blocked" : "attention"}>{cell.result.replaceAll("_", " ")}</StatusCapsule>
              <p className="mt-2 break-words text-muted-foreground">{cell.note}</p><details className="mt-3"><summary className="cursor-pointer rounded-sm text-runtime focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Evidence for ${criterion.label}, ${option.label}: ${cell.evidence.length} item${cell.evidence.length === 1 ? "" : "s"}`}>Evidence ({cell.evidence.length})</summary><EvidenceRefs items={cell.evidence} /></details></td>;
          })}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

const metricValue = (metric: MetricGridBlock["metrics"][number]) => {
  if (metric.value === null) return "Unknown";
  const value = new Intl.NumberFormat("en-US", { maximumFractionDigits: metric.unit === "USD" ? 6 : 3, ...(metric.unit === "USD" ? { style: "currency", currency: "USD" } : {}) }).format(metric.value);
  return metric.unit === "USD" ? value : metric.unit === "PERCENT" ? `${value}%` : `${value} ${{ MS: "ms", TOKENS: "tokens", COUNT: "", RATIO: "×" }[metric.unit]}`.trim();
};

export function MetricGridView({ block }: { block: unknown }) {
  const parsed = validateDisplayBlock("metricGrid", block);
  if (!parsed) return <Blocked reason="INVALID_METRIC_GRID" />;
  return <section aria-label={parsed.title} className="min-w-0 space-y-3">
    <h3 className="mono-label">{parsed.title}</h3>
    <dl className="grid gap-x-5 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">{parsed.metrics.map((metric) => <div key={metric.key} className="min-w-0 border-t border-border pt-3">
      <dt className="break-words text-xs text-muted-foreground">{metric.label}</dt>
      <dd className="mt-2 space-y-2"><div className="break-words font-mono text-2xl">{metricValue(metric)}</div><span className="sr-only">Evidence state: </span><StatusCapsule tone={metric.state === "MEASURED" ? "verified" : "attention"}>{metric.state}</StatusCapsule>
        <p className="break-words text-xs text-muted-foreground">{metric.note}</p>
        <p className="font-mono text-[11px] text-muted-foreground">Samples: {metric.sampleCount ?? "unknown"} · Coverage: {metric.coveragePercent === null ? "unknown" : `${metric.coveragePercent}%`}</p>
        <details className="text-xs"><summary className="cursor-pointer rounded-sm text-runtime focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Evidence for ${metric.label}: ${metric.evidence.length} item${metric.evidence.length === 1 ? "" : "s"}`}>Evidence ({metric.evidence.length})</summary><EvidenceRefs items={metric.evidence} /></details>
      </dd>
    </div>)}</dl>
  </section>;
}

function AssureAction({ block, taskId }: { block: Extract<Block, { kind: "action" }>; taskId: string }) {
  const fn = useServerFn(checkRunAgentVersion);
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const mutation = useMutation({
    mutationFn: () => fn({ data: { action: block.action, actionVersion: block.actionVersion, taskId } }),
    onSuccess: async () => {
      setConfirming(false);
      await Promise.all(["experience", "assure", "assure-decisions", "versions", "agent-versions", "accept", "improve"].map((key) => qc.invalidateQueries({ queryKey: [key] })));
    },
  });
  return <section aria-label="Agent version assurance" className="space-y-3 border-t border-border pt-4">
    <h4 className="mono-label">Agent version assurance{block.versionNumber ? ` · v${block.versionNumber}` : ""}</h4>
    {block.decision ? <div className="flex flex-wrap items-center gap-2"><StatusCapsule tone={block.decision.verdict === "APPROVE" ? "verified" : block.decision.verdict === "MANUAL_REVIEW" ? "attention" : "blocked"}>{block.decision.level} {block.decision.verdict}</StatusCapsule><span className="font-mono text-xs text-muted-foreground">{new Date(block.decision.createdAt).toLocaleString()}</span></div> : <p className="text-sm text-muted-foreground">No version assurance decision recorded.</p>}
    {mutation.isSuccess && <p role="status" className="text-sm">A1 {mutation.data.verdict} recorded for this run’s agent version.</p>}
    {mutation.isError && <p role="alert" className="text-sm text-blocked">{mutation.error.message || "The check could not be recorded."}</p>}
    {block.availability === "BLOCKED" && <p className="text-sm text-muted-foreground">{block.reason}</p>}
    {confirming ? <div role="group" aria-label="Confirm ASSURE check" className="space-y-2">
      <p className="text-sm">Record a new structural, authority and policy check for v{block.versionNumber}? This does not check the run’s answer, approve live access or change charges.</p>
      <div className="flex flex-wrap gap-2"><Button disabled={mutation.isPending} onClick={() => mutation.mutate()}><ShieldCheck className="size-4" />{mutation.isPending ? "Checking…" : "Confirm ASSURE check"}</Button><Button variant="outline" disabled={mutation.isPending} onClick={() => setConfirming(false)}>Cancel</Button></div>
    </div> : <Button disabled={block.availability !== "AVAILABLE" || mutation.isPending} onClick={() => { mutation.reset(); setConfirming(true); }}><ShieldCheck className="size-4" />Run ASSURE check</Button>}
  </section>;
}

function TableView({ block }: { block: TableBlock }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [q, setQ] = useState("");
  const canSort = block.interactions.some((x) => resolveInteraction(x).ok && x === "table.sort");
  const canFilter = block.interactions.some((x) => resolveInteraction(x).ok && x === "table.filter");
  // Local view state only: rows are copied, canonical data is never modified.
  const rows = useMemo(() => {
    let r = [...block.rows];
    const needle = q.trim().toLowerCase().slice(0, 50);
    if (canFilter && needle) r = r.filter((row) => Object.values(row).some((v) => String(v ?? "").toLowerCase().includes(needle)));
    if (canSort && sort) r.sort((a, b) => { const x = a[sort.key], y = b[sort.key]; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
    return r;
  }, [block.rows, q, sort, canSort, canFilter]);
  return (
    <section aria-label={block.title}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h4 className="mono-label">{block.title}</h4>
        {canFilter && <input aria-label={`Filter ${block.title}`} maxLength={50} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter…" className="h-7 rounded border border-border bg-background px-2 font-mono text-xs" />}
      </div>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">{block.rows.length ? "No rows match the filter." : "No records."}</p> : (
        <div className="overflow-x-auto"><table className="w-full font-mono text-xs">
          <thead><tr>{block.columns.map((c) => (
            <th key={c.key} scope="col" className="px-2 py-1 text-left font-normal text-muted-foreground"
              aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
              {canSort ? <button type="button" className="hover:text-foreground" onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === 1 ? -1 : 1 }))}>{c.label}{sort?.key === c.key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}</button> : c.label}
            </th>))}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-border">{block.columns.map((c) => <td key={c.key} className="px-2 py-1">{r[c.key] == null ? <span className="text-muted-foreground">unknown</span> : String(r[c.key])}</td>)}</tr>)}</tbody>
        </table></div>)}
    </section>
  );
}

function Blocked({ reason }: { reason: string }) {
  return <p role="status" className="font-mono text-xs text-blocked">Experience blocked: {reason}. The underlying run evidence is still shown elsewhere on this page.</p>;
}

export function RunExperiencePanel({ taskId }: { taskId: string }) {
  const fn = useServerFn(getRunExperience);
  const q = useQuery({ queryKey: ["experience", taskId], queryFn: () => fn({ data: { taskId } }) });
  return (
    <Panel className="mt-6" title="Evidence report">
      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading report…</p>
        : q.isError ? <Blocked reason="LOAD_FAILED" />
        : !q.data?.ok ? <Blocked reason={q.data?.reason ?? "UNAVAILABLE"} />
        : <><FreshnessBanner taskId={taskId} spec={q.data.spec} onRefresh={() => q.refetch()} /><ExperienceRenderer spec={q.data.spec} /></>}
    </Panel>
  );
}

/** Display-only freshness. Actions re-check every gate on the server whatever this shows. */
function FreshnessBanner({ taskId, spec, onRefresh }: { taskId: string; spec: ExperienceSpec; onRefresh: () => void }) {
  const fn = useServerFn(checkRunExperienceFreshness);
  const lc = spec.lifecycle;
  const f = useQuery({ queryKey: ["experience-freshness", taskId, lc?.generatedAt], enabled: !!lc, refetchInterval: 60_000, refetchOnWindowFocus: true,
    queryFn: () => fn({ data: { taskId, lifecycle: lc! } }) });
  if (!lc) return null;
  const state = f.data?.state ?? (f.isError ? "UNVERIFIED" : null);
  if (!state || state === "CURRENT") return <p className="mb-3 font-mono text-[11px] text-muted-foreground">Generated {new Date(lc.generatedAt).toLocaleTimeString()} · checked against live records</p>;
  const msg = state === "STALE" ? `Out of date: ${f.data!.changed.map((g) => GROUP_LABEL[g]).join(", ")} changed since this report was generated.`
    : state === "EXPIRED" ? "This report is over 15 minutes old. Refresh to see current evidence."
    : "Couldn't confirm this report is current. Treat it as possibly out of date.";
  return (
    <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-attention/40 bg-attention/10 px-3 py-2 text-sm">
      <span>{msg}</span>
      <Button size="sm" variant="outline" onClick={onRefresh}>Refresh report</Button>
    </div>
  );
}
