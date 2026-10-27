import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Panel } from "@/components/gateway/primitives";
import { Button } from "@/components/ui/button";

export function RunFeedback({ task }: { task: { id: string; organization_id: string; agent_id: string | null; metadata: any } }) {
  const qc = useQueryClient();
  const [rating, setRating] = useState<1 | -1 | null>(null);
  const [correction, setCorrection] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useQuery({
    queryKey: ["feedback", task.id],
    queryFn: async () => (await supabase.from("run_feedback").select("id, rating, correction, comment, source, created_at").eq("task_id", task.id).order("created_at", { ascending: false })).data ?? [],
  });
  const submit = async () => {
    if (!rating) return undefined;
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("run_feedback").insert({
      organization_id: task.organization_id, task_id: task.id, agent_id: task.agent_id,
      agent_version_id: task.metadata?.agent_version_id ?? null, rating,
      correction: correction.trim() || null, comment: comment.trim() || null, source: "USER", created_by: u.user?.id ?? null,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return undefined; }
    toast.success("Feedback recorded");
    setRating(null); setCorrection(""); setComment("");
    qc.invalidateQueries({ queryKey: ["feedback", task.id] });
    for (const key of ["outcome", "outcome-evidence", "economics", "eli", "improve", "run"]) void qc.invalidateQueries({ queryKey: [key] });
  };
  return (
    <Panel className="mt-6" title="Feedback">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => setRating(1)} className={rating === 1 ? "border-verified text-verified" : "text-muted-foreground"}>▲ good answer</Button>
        <Button variant="outline" onClick={() => setRating(-1)} className={rating === -1 ? "border-blocked text-blocked" : "text-muted-foreground"}>▼ bad answer</Button>
      </div>
      {rating && (
        <div className="mt-3 space-y-2">
          {rating === -1 && <textarea value={correction} onChange={(e) => setCorrection(e.target.value)} maxLength={20000} placeholder="Corrected answer (optional) — what it should have said" className="h-24 w-full rounded border border-border bg-background p-2 font-mono text-xs" />}
          <input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000} placeholder="Comment (optional)" className="w-full rounded border border-border bg-background p-2 text-xs" />
          <Button disabled={busy} onClick={submit}>{busy ? "Saving…" : "Submit feedback"}</Button>
        </div>
      )}
      <ul className="mt-4 space-y-1">
        {(list.data ?? []).map((f) => (
          <li key={f.id} className="font-mono text-[11px] text-muted-foreground">
            <span className={f.rating > 0 ? "text-verified" : "text-blocked"}>{f.rating > 0 ? "▲" : "▼"}</span> {new Date(f.created_at).toLocaleString()} · {f.source.toLowerCase()}
            {f.comment && ` · ${f.comment}`}{f.correction && " · corrected answer supplied"}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">Feedback is permanent and feeds the automatic diagnoses on the Improve page. Apps can also send it with <code>POST /api/public/v1/feedback</code>.</p>
    </Panel>
  );
}
