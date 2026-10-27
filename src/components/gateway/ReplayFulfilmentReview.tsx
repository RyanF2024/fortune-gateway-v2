import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { getReplayReview, recordReplayFulfilment } from "@/lib/improve.functions";

/** Blind human judgement of each replayed answer against the candidate's exact outcome criteria. Judgements are permanent. */
export function ReplayFulfilmentReview({ experimentId }: { experimentId: string }) {
  const qc = useQueryClient();
  const get = useServerFn(getReplayReview), rec = useServerFn(recordReplayFulfilment);
  const q = useQuery({ queryKey: ["improve", "review", experimentId], queryFn: () => get({ data: { experimentId } }) });
  const m = useMutation({
    mutationFn: (v: { runId: string; conclusion: "PASS" | "FAIL" }) => rec({ data: { experimentId, ...v } }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["improve", "review", experimentId] }); qc.invalidateQueries({ queryKey: ["improve", "recommendation", experimentId] }); },
  });
  return (
    <Panel title="Judge the answers" className="mt-6">
      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : q.isError || !q.data ? <p className="text-sm text-blocked">Couldn't load the answers.</p> : q.data.blocker ? <p className="text-sm text-muted-foreground">{q.data.blocker}</p> : (
        <div className="space-y-5">
          <div className="text-xs text-muted-foreground space-y-1">
            <p><span className="font-medium text-foreground">Did the answer do this?</span> {q.data.criteria?.objective}</p>
            <p>Answers are shown in a mixed order without saying which is the current version. Each judgement is permanent.</p>
          </div>
          {m.isError && <p role="alert" className="text-sm text-blocked">{(m.error as Error).message}</p>}
          {q.data.items.map((it, n) => (
            <section key={it.taskId} className="space-y-2 border-t border-border pt-4" aria-label={`Request ${n + 1}`}>
              <p className="text-xs font-medium">Request {n + 1}</p>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs">{it.input || "(no text input)"}</pre>
              <div className="grid gap-3 md:grid-cols-2">{it.answers.map((a) => a && (
                <div key={a.runId} className="space-y-2 rounded border border-border p-2">
                  <p className="text-xs font-medium">{a.label}</p>
                  <pre className="max-h-60 overflow-auto whitespace-pre-wrap text-xs">{a.text}</pre>
                  {a.conclusion ? <StatusCapsule tone={a.conclusion === "PASS" ? "verified" : "blocked"}>{a.conclusion === "PASS" ? "Met the task" : "Didn't meet the task"}</StatusCapsule>
                    : a.reviewable ? <div className="flex gap-2">
                      <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => m.mutate({ runId: a.runId, conclusion: "PASS" })} aria-label={`${a.label} for request ${n + 1} met the task`}>Met the task</Button>
                      <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => m.mutate({ runId: a.runId, conclusion: "FAIL" })} aria-label={`${a.label} for request ${n + 1} didn't meet the task`}>Didn't</Button>
                    </div> : <StatusCapsule tone="blocked">Didn't meet the task</StatusCapsule>}
                </div>))}</div>
            </section>))}
        </div>
      )}
    </Panel>
  );
}
