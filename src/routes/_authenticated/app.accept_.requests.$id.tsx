import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { cancelAcceptRequest, decideAcceptApproval, evaluateAcceptRequest, revokeAcceptRequest } from "@/lib/accept.functions";
import type { Check } from "@/lib/accept/engine";

export const Route = createFileRoute("/_authenticated/app/accept_/requests/$id")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Change request — FORTUNE//GATEWAY" },
      { name: "description", content: "Acceptance checks, evidence and decision history for one change request." },
      { property: "og:title", content: "Change request — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Acceptance checks, evidence and decisions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RequestDetail,
});

type Tone = "runtime" | "verified" | "blocked" | "attention";
const cTone = (r: string): Tone => (r === "PASS" ? "verified" : r === "FAIL" ? "blocked" : r === "N/A" ? "runtime" : "attention");
const oTone = (o: string): Tone => (o === "APPROVE" || o === "APPROVED" ? "verified" : ["REJECT", "REJECTED", "REVOKE", "REVOKED"].includes(o) ? "blocked" : o === "SUBMITTED" ? "runtime" : "attention");
const OPEN = ["SUBMITTED", "NEEDS_EVIDENCE", "EXPIRED", "HUMAN_REVIEW", "APPROVED"];

function RequestDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const evaluate = useServerFn(evaluateAcceptRequest);
  const cancel = useServerFn(cancelAcceptRequest);
  const approve = useServerFn(decideAcceptApproval);
  const revoke = useServerFn(revokeAcceptRequest);
  const q = useQuery({
    queryKey: ["accept-request", id],
    queryFn: async () => {
      const { data: req } = await supabase.from("accept_requests").select("*").eq("id", id).maybeSingle();
      if (!req) return null;
      const [a, v, d, ap, u, pm] = await Promise.all([
        supabase.from("agents").select("name").eq("id", req.agent_id).maybeSingle(),
        supabase.from("agent_versions").select("version_number").eq("id", req.version_id).maybeSingle(),
        supabase.from("accept_decisions").select("*").eq("request_id", id).order("created_at", { ascending: false }),
        supabase.from("accept_approvals").select("*").eq("request_id", id).order("created_at", { ascending: false }),
        supabase.auth.getUser(),
        supabase.from("accept_permits").select("id, deployment_mode, max_traffic_percent, issued_at, expires_at, used_at, used_for, revoked_at, revoke_reason, signature").eq("request_id", id).order("issued_at", { ascending: false }),
      ]);
      return { permits: pm.data ?? [], approvals: ap.data ?? [], me: u.data.user?.id, req, agent: a.data?.name ?? "—", version: v.data?.version_number, decisions: d.data ?? [] };
    },
  });
  const d = q.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ["accept-request", id] });
  if (q.isLoading) return <AppShell title="Change request"><p className="text-sm text-muted-foreground">Loading…</p></AppShell>;
  if (!d) return <AppShell title="Change request"><p className="text-sm">Not found. <Link to="/app/accept" className="underline">Back to Acceptance</Link></p></AppShell>;
  const { req } = d;
  const latest = d.decisions.find((x) => x.kind === "ENGINE");
  const checks = (latest?.checks ?? []) as Check[];
  const evidence = (latest?.evidence ?? []) as { type: string; ref: string; verdict: string; level?: string; at: string }[];
  const open = OPEN.includes(req.status);

  const run = async () => {
    try { const r = await evaluate({ data: { requestId: id } }); toast.success(`Decision: ${r.outcome}`); refresh(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const doCancel = async () => {
    const note = window.prompt("Why cancel? (optional)") ?? undefined;
    try { await cancel({ data: { requestId: id, note } }); toast.success("Cancelled"); refresh(); }
    catch (e) { toast.error((e as Error).message); }
  };

  const vote = async (v: "APPROVE" | "REJECT") => {
    const note = window.prompt(v === "APPROVE" ? "Note for the record (optional)" : "Why reject?") ?? undefined;
    try { const r = await approve({ data: { requestId: id, vote: v, note } }); toast.success(r.outcome === "WAITING" ? `Approval recorded (${r.count}/${r.needed})` : `Decision: ${r.outcome}`); refresh(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const doRevoke = async () => {
    const reason = window.prompt("Why revoke this approval?");
    if (!reason) return;
    try { await revoke({ data: { requestId: id, reason } }); toast.success("Revoked"); refresh(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const review = d.decisions.find((x) => x.id === req.latest_decision_id);
  const currentVotes = d.approvals.filter((a) => a.decision_id === review?.id);
  const isRequester = d.me === req.requested_by;

  return (
    <AppShell title={`${d.agent} v${d.version ?? "?"} — ${req.change_class}`} subtitle="Is this change authorized to ship?" live>
      <Link to="/app/accept" className="text-xs underline">← All change requests</Link>
      <Panel title="Request" action={
        <div className="flex gap-2">
          {open && <button className="rounded-sm bg-primary px-3 py-1 text-sm text-primary-foreground" onClick={run}>{latest ? "Re-run checks" : "Run acceptance checks"}</button>}
          {open && <button className="rounded-sm border border-border px-3 py-1 text-sm" onClick={doCancel}>Cancel</button>}
        </div>
      }>
        <div className="grid gap-2 text-sm md:grid-cols-3">
          <div>Status: <StatusCapsule tone={oTone(req.status)}>{req.status}</StatusCapsule></div>
          <div>Risk: {req.risk_class}</div>
          <div>Rollout: {req.deployment_mode} {req.requested_traffic_percent}%</div>
          <div className="md:col-span-3 text-muted-foreground">{req.justification || "No justification given."}</div>
          {req.status_reason && <div className="md:col-span-3">{req.status_reason}</div>}
        </div>
      </Panel>

      <Panel title="Human approval" action={req.status === "APPROVED" || req.status === "HUMAN_REVIEW" ? <button className="rounded-sm border border-border px-3 py-1 text-sm" onClick={doRevoke}>Revoke</button> : undefined}>
        {req.status === "HUMAN_REVIEW" ? (
          isRequester ? <p className="text-sm text-muted-foreground">Waiting for someone else — you asked for this change, so you can't approve it.</p> : (
            <div className="flex gap-2">
              <button className="rounded-sm bg-primary px-3 py-1 text-sm text-primary-foreground" onClick={() => vote("APPROVE")}>Approve</button>
              <button className="rounded-sm border border-border px-3 py-1 text-sm" onClick={() => vote("REJECT")}>Reject</button>
            </div>
          )
        ) : <p className="text-sm text-muted-foreground">Only requests waiting for human review can be approved.</p>}
        {d.approvals.length > 0 && (
          <div className="mt-3"><DataTable columns={["When", "Vote", "Role", "Note", "Round"]} rows={d.approvals.map((a) => [new Date(a.created_at).toLocaleString(), <StatusCapsule tone={a.vote === "APPROVE" ? "verified" : "blocked"}>{a.vote}</StatusCapsule>, a.approver_role, a.note || "—", a.decision_id === review?.id ? "current" : "earlier"])} /></div>
        )}
        {req.status === "HUMAN_REVIEW" && <p className="mt-2 text-xs text-muted-foreground">{currentVotes.filter((a) => a.vote === "APPROVE").length} approval(s) so far. Nobody can approve their own request or a version they wrote; one rejection ends the review. Approvals are tied to this exact evidence — re-running checks starts a fresh round.</p>}
      </Panel>

      <Panel title="Go-live permissions">
        {d.permits.length ? (
          <DataTable columns={["Mode", "Traffic cap", "Status", "Time left", "Usage", "Signature"]} rows={d.permits.map((p) => {
            const ms = new Date(p.expires_at).getTime() - Date.now();
            const status = p.revoked_at ? "REVOKED" : p.used_at ? "IN USE" : ms <= 0 ? "EXPIRED" : "VALID";
            const left = p.revoked_at || p.used_at || ms <= 0 ? "—" : `${Math.floor(ms / 3600000)}h ${Math.floor((ms % 3600000) / 60000)}m`;
            const usage = p.used_at ? `Used for ${p.used_for} on ${new Date(p.used_at).toLocaleString()}` : "Not used yet";
            return [p.deployment_mode, `${p.max_traffic_percent}%`, <StatusCapsule tone={status === "VALID" || status === "IN USE" ? "verified" : status === "REVOKED" ? "blocked" : "attention"}>{status}</StatusCapsule>, left, p.revoked_at ? `${usage}. ${p.revoke_reason}` : usage, <span className="font-mono text-xs">{p.signature.slice(0, 12)}…</span>];
          })} />
        ) : <p className="text-sm text-muted-foreground">A permission is issued automatically when this request is approved.</p>}
        <p className="mt-2 text-xs text-muted-foreground">Each permission is signed, works once, and expires. Live traffic to the new version stops as soon as it's revoked.</p>
      </Panel>

      <Panel title="Acceptance checks">
        {checks.length ? (
          <DataTable columns={["Check", "Result", "Why"]} rows={checks.map((c) => [c.label, <StatusCapsule tone={cTone(c.result)}>{c.result}</StatusCapsule>, c.reason])} />
        ) : <p className="text-sm text-muted-foreground">Checks haven't been run yet.</p>}
        <p className="mt-2 text-xs text-muted-foreground">Each check stands alone — there is no combined score. Any fail rejects; missing evidence asks for more; old evidence expires; otherwise the rule decides whether a person must approve.</p>
      </Panel>

      <Panel title="Evidence">
        {latest ? (
          <div className="space-y-2 text-sm">
            {evidence.length ? <DataTable columns={["Type", "Result", "Level", "Recorded"]} rows={evidence.map((e) => [e.type, e.verdict, e.level ?? "—", new Date(e.at).toLocaleString()])} /> : <p className="text-muted-foreground">No evidence found.</p>}
            <div className="font-mono text-xs text-muted-foreground">
              <div>Rule: {latest.policy_version ? `v${latest.policy_version}` : "none"}</div>
              <div>Version fingerprint: {latest.artifact_hash?.slice(0, 16) ?? "—"}…</div>
              <div>Evidence fingerprint: {latest.manifest_hash?.slice(0, 16) ?? "—"}…</div>
            </div>
          </div>
        ) : <p className="text-sm text-muted-foreground">Evidence is gathered when checks run.</p>}
      </Panel>

      <Panel title="Timeline">
        <DataTable columns={["When", "Event", "Detail"]} rows={[
          ...d.decisions.map((x) => [new Date(x.created_at).toLocaleString(), <StatusCapsule tone={oTone(x.outcome)}>{x.outcome}</StatusCapsule>, `${x.kind === "ENGINE" ? "Checks" : x.kind === "SYSTEM" ? "System" : x.kind === "HUMAN" ? "Person" : "Requester"}: ${x.reason}`]),
          [new Date(req.created_at).toLocaleString(), <StatusCapsule tone="runtime">SUBMITTED</StatusCapsule>, "Change request submitted."],
        ]} />
      </Panel>
    </AppShell>
  );
}
