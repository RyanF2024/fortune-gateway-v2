import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { permitState } from "@/lib/accept/control";

export const Route = createFileRoute("/_authenticated/app/accept_/live/$agentId")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Why is this live? — FORTUNE//GATEWAY" },
      { name: "description", content: "The approval chain behind an agent's live version: request, checks, approvals, assurance and permission." },
      { property: "og:title", content: "Why is this live? — FORTUNE//GATEWAY" },
      { property: "og:description", content: "The approval chain behind an agent's live version." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WhyLive,
});

const when = (t: string | null) => (t ? new Date(t).toLocaleString() : "—");

function WhyLive() {
  const { agentId } = Route.useParams();
  const q = useQuery({
    queryKey: ["why-live", agentId],
    queryFn: async () => {
      const { data: agent } = await supabase.from("agents").select("id, name, active_version_id").eq("id", agentId).maybeSingle();
      const vid = agent?.active_version_id;
      if (!vid) return { agent, version: null, permit: null, request: null, decisions: [], approvals: [], assure: null };
      const [{ data: version }, { data: permits }, { data: assure }] = await Promise.all([
        supabase.from("agent_versions").select("id, version_number, model_identifier, created_at, created_by").eq("id", vid).maybeSingle(),
        supabase.from("accept_permits").select("*").eq("version_id", vid).order("issued_at", { ascending: false }),
        supabase.from("assure_decisions").select("id, verdict, assurance_level, risk, created_at").eq("version_id", vid).order("created_at", { ascending: false }).limit(1),
      ]);
      const permit = (permits ?? []).find((p) => p.used_at) ?? permits?.[0] ?? null;
      const reqId = permit?.request_id;
      const [{ data: request }, { data: decisions }, { data: approvals }] = reqId
        ? await Promise.all([
            supabase.from("accept_requests").select("*").eq("id", reqId).maybeSingle(),
            supabase.from("accept_decisions").select("id, outcome, kind, reason, manifest_hash, created_at").eq("request_id", reqId).order("created_at"),
            supabase.from("accept_approvals").select("*").eq("request_id", reqId).order("created_at"),
          ])
        : [{ data: null }, { data: [] }, { data: [] }];
      return { agent, version, permit, request, decisions: decisions ?? [], approvals: (approvals ?? []) as any[], assure: assure?.[0] ?? null };
    },
  });
  const d = q.data;

  return (
    <AppShell title={`Why is ${d?.agent?.name ?? "this agent"} live?`} subtitle="The full chain of evidence that let the current version go live." live>
      <Link to="/app/accept/control" className="mono-label hover:text-foreground">← acceptance control room</Link>
      {q.isLoading ? <p className="mt-4 text-sm text-muted-foreground">Loading…</p> : !d?.version ? (
        <p className="mt-4 text-sm text-muted-foreground">This agent has no live version.</p>
      ) : (
        <div className="mt-4 space-y-6">
          <Panel title="Live version">
            <p className="text-sm">Version {d.version.version_number} · {d.version.model_identifier} · saved {when(d.version.created_at)}</p>
          </Panel>

          <Panel title="1. Change request">
            {d.request ? (
              <div className="space-y-1 text-sm">
                <p><Link to="/app/accept/requests/$id" params={{ id: d.request.id }} className="text-runtime hover:underline">Open request →</Link> <StatusCapsule tone={d.request.status === "APPROVED" ? "verified" : "attention"}>{d.request.status.toLowerCase()}</StatusCapsule></p>
                <p className="text-muted-foreground">{d.request.change_class} · {d.request.risk_class} risk · {d.request.deployment_mode} at {d.request.requested_traffic_percent}% · {when(d.request.created_at)}</p>
                {d.request.justification ? <p>“{d.request.justification}”</p> : null}
              </div>
            ) : <p className="text-sm text-muted-foreground">No change request is linked. This version went live before approvals were required (or by rollback to a previously approved version).</p>}
          </Panel>

          <Panel title="2. Assurance">
            {d.assure ? <p className="text-sm"><StatusCapsule tone={["APPROVE", "GRANDFATHERED"].includes(d.assure.verdict) ? "verified" : "blocked"}>{d.assure.verdict.toLowerCase()}</StatusCapsule> <span className="ml-2 text-muted-foreground">level {d.assure.assurance_level} · {d.assure.risk} risk · {when(d.assure.created_at)}</span> <Link to="/app/assure/decisions/$id" params={{ id: d.assure.id }} className="ml-2 text-runtime hover:underline">why →</Link></p> : <p className="text-sm text-muted-foreground">No assurance decision recorded on this version.</p>}
          </Panel>

          <Panel title="3. Acceptance checks" bodyClassName="p-0 sm:p-0">
            {d.decisions.length ? <DataTable columns={["when", "outcome", "by", "reason"]} rows={d.decisions.map((x) => [when(x.created_at), x.outcome, x.kind.toLowerCase(), x.reason ?? ""])} /> : <p className="p-4 text-sm text-muted-foreground">None.</p>}
          </Panel>

          <Panel title="4. People who approved" bodyClassName="p-0 sm:p-0">
            {d.approvals.length ? <DataTable columns={["when", "vote", "role", "note"]} rows={d.approvals.map((x) => [when(x.created_at), x.decision ?? x.vote ?? "", x.approver_role ?? x.role ?? "", x.note ?? ""])} /> : <p className="p-4 text-sm text-muted-foreground">No human approval was required by the rule.</p>}
          </Panel>

          <Panel title="5. Go-live permission">
            {d.permit ? (
              <div className="space-y-1 text-sm">
                <p><StatusCapsule tone={permitState(d.permit) === "REVOKED" ? "blocked" : "verified"}>{permitState(d.permit).toLowerCase()}</StatusCapsule> <span className="ml-2">{d.permit.deployment_mode} · up to {d.permit.max_traffic_percent}%</span></p>
                <p className="text-muted-foreground">Issued {when(d.permit.issued_at)} · used {when(d.permit.used_at)}{d.permit.used_for ? ` for ${d.permit.used_for}` : ""}{d.permit.revoked_at ? ` · revoked ${when(d.permit.revoked_at)} (${d.permit.revoke_reason})` : ""}</p>
                <p className="font-mono text-[11px] text-muted-foreground">signature {d.permit.signature.slice(0, 16)}… · evidence fingerprint {d.permit.manifest_hash?.slice(0, 16)}…</p>
              </div>
            ) : <p className="text-sm text-muted-foreground">No permission on record for this version.</p>}
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
