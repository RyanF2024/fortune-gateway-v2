import { Panel, DataTable, StatusCapsule } from "./primitives";
import { fmtUsd } from "@/lib/runtime-queries";

type Attempt = { id: string; attempt_number: number; execution_target_id: string | null; status: string; dispatch_evidence: unknown };
export function FabricAttemptEvidence({ attempts }: { attempts: Attempt[] }) {
  const rows = attempts.filter(a => a.execution_target_id).map(a => {
    const e = a.dispatch_evidence && typeof a.dispatch_evidence === "object" ? a.dispatch_evidence as Record<string, unknown> : {};
    const completion = typeof e["completion"] === "string" ? e["completion"] : a.status === "COMPLETED" && e["cost_known"] === true ? "COMPLETED" : "INSUFFICIENT EVIDENCE";
    return [a.attempt_number, <span key="target" className="break-all font-mono text-xs">{a.execution_target_id}</span>,
      <StatusCapsule key="completion" tone={completion === "COMPLETED" ? "verified" : "attention"}>{completion.replaceAll("_", " ")}</StatusCapsule>,
      e["data_contract"] === "SUPPLIED_MESSAGES_ONLY" && e["privacy_check"] === "PASS" ? "supplied-message destination check recorded" : "insufficient evidence",
      typeof e["reserved_usd"] === "number" ? fmtUsd(e["reserved_usd"]) : "unknown",
      e["cost_known"] === true ? "configured-rate usage cost" : "unknown remote cost",
      "no automatic retry / fallback"];
  });
  if (!rows.length) return null;
  return <Panel className="mt-6" title="Fabric execution evidence" bodyClassName="p-0 sm:p-0"><DataTable columns={["attempt", "target", "completion", "privacy boundary", "held exposure", "cost evidence", "recovery"]} rows={rows} /></Panel>;
}