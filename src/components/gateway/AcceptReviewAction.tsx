import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogContent, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from "@/components/ui/alert-dialog";
import { StatusCapsule } from "./primitives";
import { submitRunReviewRequest } from "@/lib/experience/experience.functions";
import type { ExperienceSpec } from "@/lib/experience/contracts";

export function AcceptReviewAction({ block, taskId }: { block: Extract<ExperienceSpec["blocks"][number], { kind: "acceptAction" }>; taskId: string }) {
  const fn = useServerFn(submitRunReviewRequest);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: () => fn({ data: { action: "accept.submit_review_request", actionVersion: 1, taskId } }),
    onSuccess: async () => {
      setOpen(false);
      await Promise.all(["experience", "accept", "accept-request", "accept-control"].map((key) => qc.invalidateQueries({ queryKey: [key] })));
    },
  });
  const request = block.request ?? (mutation.data ? { id: mutation.data.requestId, status: mutation.data.status } : null);
  return <section aria-label="Agent version ACCEPT review" className="space-y-3 border-t border-border pt-4">
    <h4 className="mono-label">ACCEPT review{block.versionNumber ? ` · v${block.versionNumber}` : ""}</h4>
    <div className="flex flex-wrap gap-2"><StatusCapsule tone="attention">SHADOW · 0% traffic</StatusCapsule>{request && <StatusCapsule tone="attention">{request.status}</StatusCapsule>}</div>
    {request ? <Link to="/app/accept/requests/$id" params={{ id: request.id }} className="text-sm text-runtime underline">Open ACCEPT review request</Link> : <>
      {block.availability === "BLOCKED" && <p className="text-sm text-muted-foreground">{block.reason}</p>}
      <Button disabled={block.availability !== "AVAILABLE" || mutation.isPending} onClick={() => { mutation.reset(); setOpen(true); }}><FileCheck className="size-4" />Submit for ACCEPT review</Button>
    </>}
    {mutation.isSuccess && <p role="status" className="text-sm">{mutation.data.reused ? "Existing review request retrieved." : "Review request submitted."} No approval or live permission granted.</p>}
    {!open && mutation.isError && <p role="alert" className="text-sm text-blocked">{mutation.error.message}</p>}
    <AlertDialog open={open} onOpenChange={(value) => { if (!mutation.isPending) setOpen(value); }}>
      <AlertDialogContent className="max-w-[min(32rem,calc(100%-2rem))]">
        <AlertDialogTitle>Submit v{block.versionNumber} for ACCEPT review?</AlertDialogTitle>
        <AlertDialogDescription>Request an agent-configuration review of this run’s exact recorded version, for SHADOW at 0% traffic. ASSURE and current rules will be checked again. This does not evaluate the request, cast a vote, issue a permit, run a model or activate a version.</AlertDialogDescription>
        {mutation.isError && <p role="alert" className="text-sm text-blocked">{mutation.error.message}</p>}
        <AlertDialogFooter><AlertDialogCancel disabled={mutation.isPending}>Cancel</AlertDialogCancel><Button disabled={mutation.isPending} onClick={() => mutation.mutate()}><FileCheck className="size-4" />{mutation.isPending ? "Submitting…" : "Confirm review request"}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}