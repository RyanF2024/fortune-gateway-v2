import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { previewRuleChangeImpact } from "@/lib/governance/governance.functions";
import type { RuleKind } from "@/lib/governance/overview";

/** Save button that first shows which waiting approvals and failed runs the change would touch. Preview only — saving still goes through the normal rule checks. */
export function RuleChangePreview({ orgId, kind, ruleId, label, className, disabled, onConfirm }: { orgId: string; kind: RuleKind; ruleId: string | null; label: string; className?: string; disabled?: boolean; onConfirm: () => void | Promise<void> }) {
  const [open, setOpen] = useState(false);
  const preview = useServerFn(previewRuleChangeImpact);
  const q = useQuery({ queryKey: ["rule-impact", orgId, kind, ruleId], queryFn: () => preview({ data: { orgId, kind, ruleId } }), enabled: open, staleTime: 0 });
  const d = q.data;
  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={() => setOpen(true)}>{label}</button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent className="max-h-[85vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Before you save: what this change touches</AlertDialogTitle>
            <AlertDialogDescription>Nothing has been saved yet. This lists open work the change could affect; it doesn't block or approve anything.</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3 text-sm">
            {q.isLoading ? <p className="text-muted-foreground">Checking open work…</p>
              : q.isError ? <p className="text-destructive">Couldn't check — the impact is unknown, not zero.</p>
              : d && d.state === "UNAVAILABLE" ? <p className="text-destructive">{d.note}</p>
              : d ? (
                <>
                  {d.note && <p className="text-muted-foreground">{d.note}</p>}
                  {(kind === "accept_policy" || kind === "assure_policy") && (
                    <section aria-label="Waiting approvals">
                      <p className="font-medium">{d.pending.length} waiting approval{d.pending.length === 1 ? "" : "s"} will be judged against the new rule</p>
                      <ul className="mt-1 space-y-1">{d.pending.slice(0, 20).map((p) => <li key={p.id} className="text-xs"><Link to="/app/accept" className="underline">{p.change_class.toLowerCase()} · {p.risk_class.toLowerCase()} risk · {p.status.toLowerCase().replace("_", " ")}</Link> <span className="text-muted-foreground">{new Date(p.created_at).toLocaleString()}</span></li>)}</ul>
                    </section>
                  )}
                  {kind === "execution_policy" && ruleId && (
                    <section aria-label="Failed runs">
                      <p className="font-medium">{d.failed.length} failed run{d.failed.length === 1 ? "" : "s"} in the last 7 days ran under this rule</p>
                      <ul className="mt-1 space-y-1">{d.failed.slice(0, 20).map((t) => <li key={t.id} className="text-xs"><Link to="/app/runs/$id" params={{ id: t.id }} className="underline">{t.status.toLowerCase()}{t.error_code ? ` · ${t.error_code}` : ""}</Link> <span className="text-muted-foreground">{new Date(t.created_at).toLocaleString()}</span></li>)}</ul>
                    </section>
                  )}
                </>
              ) : null}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={q.isLoading} onClick={() => { void onConfirm(); }}>Save change</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
