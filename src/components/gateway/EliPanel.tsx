import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, FilePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Panel, StatusCapsule } from "./primitives";
import { analyseEli, recordEliCandidate, feedEliRecommendation } from "@/lib/eli/eli.functions";
import { fmtUsd } from "@/lib/runtime-queries";
import { EliCriteria } from "./EliCriteria";
import type { Json } from "@/integrations/supabase/types";
import { Link } from "@tanstack/react-router";

function candidateSummary(value: Json | null) {
  const metadata = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const proposal = metadata["proposed_recommendation"];
  return { version: typeof metadata["version"] === "number" ? metadata["version"] : 1, type: typeof metadata["type"] === "string" ? metadata["type"].replaceAll("_", " ") : "ADVISORY",
    criteriaVersion: typeof metadata["criteria_version"] === "number" ? metadata["criteria_version"] : null,
    proposal: proposal && typeof proposal === "object" && !Array.isArray(proposal) ? Object.entries(proposal).map(([key, v]) => `${key.replaceAll("_", " ")}: ${String(v)}`).join(" · ") : null };
}

export function EliPanel({ orgId, role }: { orgId: string; role: string | null }) {
  const [requested, setRequested] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const analyse = useServerFn(analyseEli), record = useServerFn(recordEliCandidate), feed = useServerFn(feedEliRecommendation);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["eli", orgId], enabled: requested, retry: false, queryFn: () => analyse({ data: { org: orgId } }) });
  const d = q.data;
  const canCreate = ["DEVELOPER", "ADMIN", "ORG_OWNER", "PLATFORM_OWNER"].includes(role ?? "");
  const canAdmin = ["ADMIN", "ORG_OWNER", "PLATFORM_OWNER"].includes(role ?? "");
  const feedRecommendation = async (key: string) => {
    setBusy(key);
    try { const result = await feed({ data: { org: orgId, key } }); toast.success(result.created ? "Recommendation added to Improve" : "Recommendation already in Improve"); await qc.invalidateQueries({ queryKey: ["eli", orgId] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Recommendation could not be recorded"); }
    finally { setBusy(null); }
  };
  const save = async (key: string) => {
    setBusy(key);
    try { const result = await record({ data: { org: orgId, key } }); toast.success(result.created ? "Advisory candidate recorded" : "Candidate already recorded"); await qc.invalidateQueries({ queryKey: ["eli", orgId] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Candidate could not be recorded"); }
    finally { setBusy(null); }
  };
  return <Panel title="ELI · execution efficiency" className="mt-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap gap-2"><StatusCapsule tone="attention">advisory only</StatusCapsule><StatusCapsule tone="blocked">production unavailable</StatusCapsule></div>
      <Button variant="outline" size="sm" disabled={q.isFetching} onClick={() => { if (requested) void q.refetch(); else setRequested(true); }}><Search />{q.isFetching ? "Analysing…" : "Analyse evidence"}</Button>
    </div>
    {q.isError ? <p role="alert" className="mt-4 text-sm text-blocked">{q.error instanceof Error ? q.error.message : "Evidence unavailable."}</p> : null}
    {!requested ? <p className="mt-4 text-sm text-muted-foreground">No ELI analysis requested.</p> : !d ? null : <>
      <dl className="mt-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[ ["30-day population", `${d.taskCount} runs`], ["attempts / evaluations", `${d.attemptCount} / ${d.evaluationCount}`], ["net realised savings", "Unknown"], ["incremental overhead", "Unmeasured"] ].map(([label, value]) => <div key={label}><dt className="mono-label">{label}</dt><dd className="mt-1 font-mono text-sm">{value}</dd></div>)}
      </dl>
      {d.truncated ? <p className="mt-4 text-sm text-blocked">Evidence exceeds the analysis limits. Candidate recording is blocked.</p> : null}
      <EliCriteria orgId={orgId} agents={d.agents} criteria={d.criteria} canAdmin={canAdmin} onSaved={() => { void q.refetch(); }} />
      <h3 className="mono-label mt-6">Outcome-constrained recommendations</h3>
      <h3 className="mono-label mt-4">Hybrid target evidence</h3>
      {!d.hybrid.length ? <p className="mt-2 text-sm text-muted-foreground">No registered hybrid targets.</p> : <ul className="mt-2 divide-y divide-border">{d.hybrid.map(h => <li key={h.targetId} className="space-y-1 py-3"><p className="text-sm">{h.name} · {h.kind}</p><p className="text-xs text-muted-foreground">Readiness: {h.readiness} · recorded {h.recordedReadiness} · privacy: {h.privacy}</p><p className="text-xs text-muted-foreground">{h.attempts} recorded attempts · {h.retries} additional attempts · {h.policies.length} explicit data policies</p></li>)}</ul>}
      {d.hybridTruncated ? <p className="text-xs text-blocked">Hybrid evidence truncated; recommendation recording blocked.</p> : null}
      <h3 className="mono-label mt-4">Canonical execution outcomes</h3>
      <p className="mt-2 text-xs text-muted-foreground">Cost per successful outcome: {d.outcomeSummary.value === null ? "Unknown" : fmtUsd(d.outcomeSummary.value)} · {d.outcomeSummary.successes} proven successes · reporting only</p>
      <ul className="mt-2 divide-y divide-border">{d.executionOutcomes.map(o => <li key={o.taskId} className="flex flex-wrap gap-3 py-2 text-xs"><Link to="/app/runs/$id" params={{ id: o.taskId }} className="font-mono text-runtime">{o.taskId.slice(0, 12)} →</Link><span>{o.status} · {o.state}</span><span>{o.cost === null ? "Unknown cost" : fmtUsd(o.cost)}</span><span>{o.targetIds.length ? `${o.targetIds.length} Fabric target` : "established path"}</span></li>)}</ul>
      {!d.recommendations.length ? <p className="mt-2 text-sm text-muted-foreground">No recommendations available; saved outcome criteria and recorded agent-version runs are required.</p> : <ul className="mt-2 divide-y divide-border">{d.recommendations.map(r => <li key={r.key} className="space-y-2 py-4">
        <div className="flex flex-wrap items-center gap-2"><h4 className="text-sm font-medium">{r.title}</h4><StatusCapsule tone="attention">{r.type.replaceAll("_", " ")} · proposed</StatusCapsule></div>
        <p className="text-xs text-muted-foreground">Criteria v{r.criteriaVersion} · {r.criteria.objective} · baseline {r.baselineState.toLowerCase()} · {r.taskIds.length} runs</p>
        <p className="text-xs text-muted-foreground">{r.estimatedSaving === null ? "Savings unmeasured" : `Configured-rate gross saving estimate: ${fmtUsd(r.estimatedSaving)}`} · net savings unknown</p>
        <ul className="list-inside list-disc text-xs text-muted-foreground">{r.blockers.map(b => <li key={b}>{b}</li>)}</ul>
        {canCreate ? <Button size="sm" variant="outline" disabled={busy !== null || d.truncated} onClick={() => void feedRecommendation(r.key)}><FilePlus />Add to Improve</Button> : null}
      </li>)}</ul>}
      <h3 className="mono-label mt-6">repeated recorded inputs</h3>
      {!d.opportunities.length ? <p className="mt-2 text-sm text-muted-foreground">No exact repeats found in this bounded population.</p> : <ul className="mt-2 divide-y divide-border">{d.opportunities.map(o => <li key={o.key} className="space-y-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h4 className="text-sm font-medium">{o.taskIds.length} runs · identical recorded inputs</h4><StatusCapsule tone="attention">insufficient evidence</StatusCapsule></div>
        <p className="text-xs text-muted-foreground">Configured-rate attributed spend: {o.attributedCost === null ? "Unknown" : fmtUsd(o.attributedCost)} · {o.unknownCosts} unknown costs · {o.outcome.successes} evidenced successes / {o.outcome.population} runs. Cost per successful outcome: {o.outcome.value === null ? "Unknown" : fmtUsd(o.outcome.value)}.</p>
        <p className="text-xs text-muted-foreground">Removal, safe reuse and outcome preservation are unproven. Effective options, intentional repetitions, side effects, independent criteria and overhead require review.</p>
        <details className="text-xs"><summary className="cursor-pointer text-runtime">Canonical run references</summary><ul className="mt-2 break-all font-mono">{o.taskIds.map(id => <li key={id}>{id}</li>)}</ul></details>
        {canCreate ? <Button variant="outline" size="sm" disabled={busy !== null || d.truncated || !o.baseVersionId || !o.agentId} onClick={() => void save(o.key)}><FilePlus />{busy === o.key ? "Recording…" : "Record advisory candidate"}</Button> : null}
        {!o.baseVersionId || !o.agentId ? <p className="text-xs text-blocked">No recorded agent version; IMPROVE candidate creation is blocked.</p> : null}
      </li>)}</ul>}
      <h3 className="mono-label mt-6">ELI candidates</h3>
      {!d.candidates.length ? <p className="mt-2 text-sm text-muted-foreground">No ELI candidates recorded.</p> : <ul className="mt-2 divide-y divide-border">{d.candidates.map(c => {
        const summary = candidateSummary(c.eli_metadata);
        return <li key={c.id} className="py-3"><div className="flex flex-wrap items-center gap-2"><span className="text-sm">{c.title}</span><StatusCapsule tone="attention">{c.status} · inconclusive</StatusCapsule></div><p className="mt-1 break-all font-mono text-xs text-muted-foreground">{c.id} · contract v{summary.version} · {summary.type} · baseline {c.base_version_id}{summary.criteriaVersion ? ` · criteria v${summary.criteriaVersion}` : ""}</p>{summary.proposal ? <p className="mt-2 break-words text-xs">{summary.proposal}</p> : null}<p className="mt-2 text-xs text-muted-foreground">High risk · no executable change · no verified net savings · approval and rollout unavailable.</p></li>;
      })}</ul>}
      {d.candidatesTruncated ? <p className="mt-2 text-xs text-muted-foreground">Showing the latest 50 ELI candidates.</p> : null}
      <h3 className="mono-label mt-6">your private Context inspections</h3>
      {!d.context.length ? <p className="mt-2 text-sm text-muted-foreground">No accessible recent Context inspections.</p> : <ul className="mt-2 space-y-2">{d.context.map(c => <li key={c.id} className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs"><span>{c.status}</span><span>policy v{c.policy_version}</span><span>{c.duration_ms}ms assembly</span><span className="text-muted-foreground">not supplied to execution · actual tokens unknown</span></li>)}</ul>}
      {d.contextTruncated ? <p className="mt-2 text-xs text-muted-foreground">Showing the latest 20 accessible inspections.</p> : null}
    </>}
  </Panel>;
}