import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { getDecisionEvidence } from "@/lib/governance/governance.functions";
import type { EvidenceStatus } from "@/lib/governance/reconstruct";

const TONE: Record<EvidenceStatus, "verified" | "attention" | "blocked"> = { VERIFIED: "verified", CONDITIONAL: "attention", UNTESTED: "attention", BLOCKED: "blocked", INSUFFICIENT_EVIDENCE: "attention" };
const LABEL: Record<EvidenceStatus, string> = { VERIFIED: "Verified", CONDITIONAL: "Conditional", UNTESTED: "Untested", BLOCKED: "Blocked", INSUFFICIENT_EVIDENCE: "Insufficient evidence" };
const COMPLIANCE = { CONSISTENT_WITH_RECORDED_CONDITIONS: ["Consistent with recorded conditions", "verified"], CANNOT_ESTABLISH: ["Can't establish compliance", "attention"], CONTRADICTED: ["Evidence contradicts", "blocked"] } as const;

/** Governance reconstruction for one run. Evidence quality only; it never approves or blocks anything itself. */
export function DecisionEvidencePanel({ taskId }: { taskId: string }) {
  const fn = useServerFn(getDecisionEvidence);
  const q = useQuery({ queryKey: ["governance", "decision", taskId], queryFn: () => fn({ data: { taskId } }) });
  return (
    <Panel title="Decision evidence" className="mt-6">
      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : q.isError || !q.data ? <p className="text-sm text-blocked">Couldn't load the decision evidence.</p> : "unavailable" in q.data ? <p className="text-sm text-muted-foreground">{q.data.unavailable}</p> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusCapsule tone={COMPLIANCE[q.data.compliance.state][1]}>{COMPLIANCE[q.data.compliance.state][0]}</StatusCapsule>
            <span className="text-xs text-muted-foreground">{q.data.compliance.reason} Derived conclusion; it doesn't grant or remove permission.</span>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-left text-xs">
            <caption className="sr-only">Evidence for each governance question about this run</caption>
            <thead><tr className="text-muted-foreground"><th scope="col" className="p-2">Question</th><th scope="col" className="p-2">Recorded facts</th><th scope="col" className="p-2">Evidence</th></tr></thead>
            <tbody>{q.data.sections.map((s) => (
              <tr key={s.key} className="border-t border-border align-top"><th scope="row" className="p-2 font-medium">{s.title}</th>
                <td className="p-2"><ul className="space-y-0.5">{s.facts.map((f) => <li key={f}>{f}</li>)}</ul>{s.derived.map((d) => <p key={d} className="mt-1 text-muted-foreground">Derived: {d}</p>)}</td>
                <td className="p-2"><StatusCapsule tone={TONE[s.status]}>{LABEL[s.status]}</StatusCapsule></td></tr>))}</tbody>
          </table></div>
          {q.data.contradictions.length > 0 && <div role="alert"><p className="text-xs font-medium text-blocked">Contradictions</p><ul className="list-disc pl-5 text-xs">{q.data.contradictions.map((c) => <li key={c}>{c}</li>)}</ul></div>}
          <div><p className="text-xs font-medium">Changed since this run</p>{q.data.laterChanges.length ? <ul className="list-disc pl-5 text-xs">{q.data.laterChanges.map((c) => <li key={c.what}>{c.what} <span className="text-muted-foreground">{c.effect}</span></li>)}</ul> : <p className="text-xs text-muted-foreground">No later change found in the records checked (policy, version, permit, ASSURE).</p>}</div>
        </div>
      )}
    </Panel>
  );
}
