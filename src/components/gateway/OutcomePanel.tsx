import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { classifyOutcome, type EvalRow } from "@/lib/outcome/evaluate";
import { evaluateTaskOutcome } from "@/lib/outcome/outcome.functions";

export function OutcomePanel({ taskId }: { taskId: string }) {
  const qc = useQueryClient();
  const run = useServerFn(evaluateTaskOutcome);
  const [msg, setMsg] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["outcome", taskId],
    queryFn: async () => {
      const { data, error } = await supabase.from("outcome_evaluations").select("id, definition_key, definition_version, method, status, conclusion, dimensions, created_at").eq("task_id", taskId).order("created_at");
      if (error) throw error;
      return (data ?? []) as unknown as (EvalRow & { id: string })[];
    },
  });
  const outcome = classifyOutcome(q.data ?? []);
  const tone = outcome.state === "SUCCEEDED" ? "verified" : outcome.state === "FAILED" ? "blocked" : "attention";
  return (
    <Panel className="mt-6" title="Outcome">
      <div className="flex flex-wrap items-center gap-3">
        <StatusCapsule tone={tone}>{q.error ? "COULD NOT LOAD" : outcome.state.replace("_", " ")}</StatusCapsule>
        <span className="text-xs text-muted-foreground">{q.error ? "Evaluations unavailable — not a pass." : outcome.reason}</span>
        <Button size="sm" variant="outline" className="ml-auto" onClick={async () => {
          setMsg(null);
          try { const r = await run({ data: { taskId } }); setMsg(r.recorded ? `Recorded ${r.recorded} check(s).` : "Already up to date."); qc.invalidateQueries({ queryKey: ["outcome", taskId] }); qc.invalidateQueries({ queryKey: ["run", taskId] }); }
          catch (e) { setMsg(e instanceof Error ? e.message : "Failed."); }
        }}>Evaluate outcome</Button>
      </div>
      {msg && <p className="mt-2 text-xs text-muted-foreground">{msg}</p>}
      <ul className="mt-3 space-y-2">
        {(q.data ?? []).map((e) => (
          <li key={e.id} className="font-mono text-[11px]">
            <span className="text-runtime">{e.definition_key}@{e.definition_version}</span> · {e.method} · {e.status}{e.conclusion ? ` · ${e.conclusion}` : ""}
            <ul className="ml-4 text-muted-foreground">{(e.dimensions ?? []).map((d) => <li key={d.dimension}>{d.dimension}: {d.result}{d.critical ? " (critical)" : ""} — {d.note}</li>)}</ul>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-muted-foreground">A finished run is not proof it was useful. Usefulness needs a human rating or another check.</p>
    </Panel>
  );
}
