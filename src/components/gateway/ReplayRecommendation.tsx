import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { getReplayRecommendation } from "@/lib/improve.functions";

const LABEL = { INSUFFICIENT_EVIDENCE: "Insufficient evidence", KEEP_BASELINE: "Keep baseline", WORTH_REVIEW: "Candidate worth review" } as const;
const fmt = (k: string, v: number | null) => v === null ? "Unknown" : k === "cost" ? `$${v.toFixed(6)}` : k === "latency" ? `${Math.round(v)} ms` : `${v.toFixed(0)}%`;

/** Advisory only. Promotion still requires saving a draft version, ASSURE approval and an ACCEPT review. */
export function ReplayRecommendation({ experimentId }: { experimentId: string }) {
  const fn = useServerFn(getReplayRecommendation);
  const q = useQuery({ queryKey: ["improve", "recommendation", experimentId], queryFn: () => fn({ data: { experimentId } }) });
  return (
    <Panel title="Recommendation" className="mt-6">
      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : q.isError || !q.data ? <p className="text-sm text-blocked">Couldn't load the replay evidence.</p> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusCapsule tone={q.data.verdict === "WORTH_REVIEW" ? "verified" : q.data.verdict === "KEEP_BASELINE" ? "blocked" : "attention"}>{LABEL[q.data.verdict]}</StatusCapsule>
            <span className="text-xs text-muted-foreground">Advice only. This doesn't approve or deploy anything.</span>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-left text-xs">
            <caption className="sr-only">Baseline and candidate compared by dimension</caption>
            <thead><tr className="text-muted-foreground"><th scope="col" className="p-2">Dimension</th><th scope="col" className="p-2">Baseline</th><th scope="col" className="p-2">Candidate</th><th scope="col" className="p-2">Evidence</th></tr></thead>
            <tbody>{Object.entries(q.data.dimensions).map(([k, d]) => (
              <tr key={k} className="border-t border-border"><th scope="row" className="p-2 font-medium capitalize">{k}<p className="font-normal text-muted-foreground">{d.note}</p></th>
                <td className="p-2 font-mono">{fmt(k, d.baseline)}</td><td className="p-2 font-mono">{fmt(k, d.candidate)}</td>
                <td className="p-2"><StatusCapsule tone={d.state === "MEASURED" ? "verified" : "attention"}>{d.state}</StatusCapsule></td></tr>))}</tbody>
          </table></div>
          <p className="font-mono text-[11px] text-muted-foreground">Spent ${q.data.exposure.spent.toFixed(4)} · reserved ${q.data.exposure.reserved.toFixed(4)} · unconfirmed ${q.data.exposure.unknown.toFixed(4)}</p>
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{q.data.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
          <p className="text-xs text-muted-foreground">To go further: save as a draft version, get an ASSURE approval, then submit an ACCEPT review. Live traffic stays at 0% until people approve it.</p>
        </div>
      )}
    </Panel>
  );
}
