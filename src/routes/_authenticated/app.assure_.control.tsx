import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { buildIncidents, type Incident } from "@/lib/assure/control";
import { atLeast } from "@/lib/org-queries";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/assure_/control")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Assurance control room — FORTUNE//GATEWAY" },
      { name: "description", content: "Every agent's pending changes, assurance verdicts, rollout status and live incidents in one place." },
      { property: "og:title", content: "Assurance control room — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Pending changes, verdicts, rollouts and incidents per agent." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Control,
});

type Tone = "runtime" | "verified" | "blocked" | "attention";
const vTone = (v?: string): Tone => (!v ? "attention" : v === "APPROVE" || v === "GRANDFATHERED" ? "verified" : v === "MANUAL_REVIEW" || v === "INCONCLUSIVE" ? "attention" : "blocked");
const rTone = (s?: string): Tone => (s === "ACTIVE" ? "runtime" : s === "ROLLED_BACK" || s === "CANCELLED" ? "blocked" : "verified");
const sevTone = (s: string): Tone => (s === "CRITICAL" || s === "HIGH" ? "blocked" : "attention");
const ago = (d: string) => { const m = Math.round((Date.now() - +new Date(d)) / 60000); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };

function Control() {
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const q = useQuery({
    queryKey: ["assure-control", orgId], enabled: !!orgId, refetchInterval: 15000,
    queryFn: async () => {
      const since = new Date(Date.now() - 7 * 864e5).toISOString();
      const [a, c, d, r, s, v, al, res] = await Promise.all([
        supabase.from("agents").select("id, name, active_version_id").eq("organization_id", orgId!).order("name"),
        supabase.from("improvement_candidates").select("id, agent_id, title, status, created_at").eq("organization_id", orgId!).neq("status", "SAVED_AS_VERSION").order("created_at", { ascending: false }).limit(200),
        supabase.from("assure_decisions").select("id, agent_id, candidate_id, version_id, verdict, kind, risk, created_at").eq("organization_id", orgId!).order("created_at", { ascending: false }).limit(300),
        supabase.from("version_rollouts").select("id, agent_id, stages, stage_index, status, reason, created_at").eq("organization_id", orgId!).order("created_at", { ascending: false }).limit(100),
        supabase.from("shadow_tests").select("id, agent_id, status, runs_done, max_runs").eq("organization_id", orgId!).eq("status", "ACTIVE"),
        supabase.from("assure_violations").select("id, agent_id, candidate_id, run_id, severity, source, message, created_at").eq("organization_id", orgId!).gte("created_at", since).order("created_at", { ascending: false }).limit(50),
        supabase.from("runtime_alerts").select("id, rule, severity, status, message, last_seen").eq("organization_id", orgId!).neq("status", "RESOLVED").order("last_seen", { ascending: false }).limit(30),
        supabase.from("assure_incident_resolutions").select("source_type, source_id").eq("organization_id", orgId!).gte("created_at", since),
      ]);
      return { agents: a.data ?? [], cands: c.data ?? [], decs: d.data ?? [], rolls: r.data ?? [], shadows: s.data ?? [], viol: v.data ?? [], alerts: al.data ?? [], resolved: res.data ?? [] };
    },
  });
  const d = q.data;
  const pending = d?.cands.filter((c) => !["REJECTED", "ARCHIVED", "WITHDRAWN"].includes(c.status)) ?? [];
  const latestFor = (cid: string) => d?.decs.find((x) => x.candidate_id === cid);
  const awaiting = pending.filter((c) => latestFor(c.id)?.verdict === "MANUAL_REVIEW").length;
  const activeRolls = d?.rolls.filter((r) => r.status === "ACTIVE") ?? [];
  const rolledBack = d?.rolls.filter((r) => r.status === "ROLLED_BACK" && +new Date(r.created_at) > Date.now() - 7 * 864e5).length ?? 0;
  const incidents: Incident[] = d ? buildIncidents(d) : [];
  const qc = useQueryClient();
  const canResolve = atLeast(role, "OPERATOR");
  const resolve = async (i: Incident) => {
    const note = window.prompt("What fixed it? (optional)") ?? null;
    if (note === null) return;
    const { error } = i.kind === "ALERT"
      ? await supabase.rpc("set_alert_status", { _id: i.id, _status: "RESOLVED" })
      : await supabase.from("assure_incident_resolutions").insert({ organization_id: orgId!, source_type: i.kind, source_id: i.id, note: note.slice(0, 1000), resolved_by: (await supabase.auth.getUser()).data.user!.id });
    if (error) { toast.error(error.message); return; }
    toast.success("Marked as resolved"); qc.invalidateQueries({ queryKey: ["assure-control", orgId] });
  };
  const name = (id: string | null) => d?.agents.find((a) => a.id === id)?.name ?? "—";

  return (
    <AppShell title="Assurance control room" subtitle="Every agent's pending changes, verdicts and rollouts — refreshes every 15 seconds" live>
      {!orgId ? <NoOrg loading={loading} /> : !d ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />
            <div className="flex gap-3 text-sm"><Link to="/app/assure" className="text-runtime hover:underline">Assurance →</Link><Link to="/app/improve" className="text-runtime hover:underline">Improve →</Link></div>
          </div>
          <div className="grid gap-3 md:grid-cols-5">
            <Metric label="pending changes" value={String(pending.length)} note="not yet saved as a version" tone="runtime" />
            <Metric label="awaiting human review" value={String(awaiting)} note="latest verdict" tone={awaiting ? "attention" : "verified"} />
            <Metric label="live rollouts" value={String(activeRolls.length)} note={`${d.shadows.length} shadow tests running`} tone="runtime" />
            <Metric label="rolled back · 7d" value={String(rolledBack)} note="automatic, by rule" tone={rolledBack ? "blocked" : "verified"} />
            <Metric label="open incidents" value={String(incidents.length)} note="serious problems & live alerts · 7d" tone={incidents.length ? "blocked" : "verified"} />
          </div>

          <Panel title="Agents" className="mt-6" bodyClassName="p-0">
            {d.agents.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No agents yet.</p> : (
              <DataTable columns={["agent", "live version", "pending changes", "latest verdict", "rollout", "shadow test"]}
                rows={d.agents.map((a) => {
                  const p = pending.filter((c) => c.agent_id === a.id);
                  const live = d.decs.find((x) => x.version_id && x.version_id === a.active_version_id);
                  const last = d.decs.find((x) => x.agent_id === a.id);
                  const roll = d.rolls.find((r) => r.agent_id === a.id);
                  const sh = d.shadows.find((s) => s.agent_id === a.id);
                  return [
                    a.name,
                    !a.active_version_id ? <span className="text-muted-foreground">none</span> : <StatusCapsule tone={vTone(live?.verdict ?? "GRANDFATHERED")}>{(live?.verdict ?? "approved").toLowerCase().replace("_", " ")}</StatusCapsule>,
                    String(p.length),
                    last ? <Link to="/app/assure/decisions/$id" params={{ id: last.id }}><StatusCapsule tone={vTone(last.verdict)}>{last.verdict.toLowerCase().replace("_", " ")}</StatusCapsule></Link> : <span className="text-muted-foreground">—</span>,
                    roll ? <span><StatusCapsule tone={rTone(roll.status)}>{roll.status.toLowerCase().replace("_", " ")}</StatusCapsule>{roll.status === "ACTIVE" && <span className="ml-1 font-mono text-[11px] text-muted-foreground">{roll.stages?.[roll.stage_index] ?? "?"}%</span>}</span> : <span className="text-muted-foreground">—</span>,
                    sh ? `${sh.runs_done}/${sh.max_runs} runs` : "—",
                  ];
                })} />
            )}
          </Panel>

          <Panel title="Pending changes" className="mt-6" bodyClassName="p-0">
            {pending.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Nothing waiting. Proposed changes from Improve appear here with their assurance verdict.</p> : (
              <DataTable columns={["proposed", "agent", "change", "stage", "verdict", ""]}
                rows={pending.slice(0, 30).map((c) => {
                  const v = latestFor(c.id);
                  return [ago(c.created_at), name(c.agent_id), c.title, c.status.toLowerCase().replace(/_/g, " "),
                    v ? <StatusCapsule tone={vTone(v.verdict)}>{v.verdict.toLowerCase().replace("_", " ")}</StatusCapsule> : <span className="text-muted-foreground">not checked</span>,
                    v ? <Link to="/app/assure/decisions/$id" params={{ id: v.id }} className="text-runtime hover:underline">why →</Link> : <Link to="/app/assure" className="text-runtime hover:underline">run →</Link>];
                })} />
            )}
          </Panel>

          <Panel title="Incidents · last 7 days" className="mt-6" bodyClassName="p-0">
            {incidents.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No incidents. Serious assurance problems, automatic rollbacks and live alerts show up here.</p> : (
              <DataTable columns={["when", "severity", "source", "agent", "what happened", ""]}
                rows={incidents.slice(0, 30).map((i) => [ago(i.when), <StatusCapsule tone={sevTone(i.severity)}>{i.severity.toLowerCase()}</StatusCapsule>, i.source, name(i.agent_id), i.message, canResolve ? <button className="text-runtime hover:underline" onClick={() => resolve(i)}>mark resolved</button> : ""])} />
            )}
          </Panel>
        </>
      )}
    </AppShell>
  );
}
