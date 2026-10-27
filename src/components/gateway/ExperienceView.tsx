import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { checkRunAgentVersion, getRunExperience } from "@/lib/experience/experience.functions";
import { Button } from "@/components/ui/button";
import { ShieldCheck } from "lucide-react";
import { resolveInteraction, validateSpec, type ExperienceSpec } from "@/lib/experience/contracts";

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
    case "action": return <AssureAction block={block} taskId={taskId} />;
    case "report": return (
      <section aria-label={block.title} className="space-y-2">
        {block.sections.map((s, i) => <div key={i}><h4 className="mono-label">{s.heading}</h4><p className="whitespace-pre-wrap text-sm">{s.body}</p></div>)}
      </section>);
    case "table": return <TableView block={block} />;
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
        : <ExperienceRenderer spec={q.data.spec} />}
    </Panel>
  );
}
