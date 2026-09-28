import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { useCurrentOrg } from "@/lib/registry";
import { fmtUsd } from "@/lib/runtime-queries";
import { useImproveControl, perVersion, type ControlData, type CRVersion } from "@/lib/improve/control-queries";

export const Route = createFileRoute("/_authenticated/app/lineage")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Version family tree — FORTUNE//GATEWAY" },
      { name: "description", content: "Where every agent version came from: parent, proposed change, test verdict, approval and rollout." },
      { property: "og:title", content: "Version family tree — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Every agent version traced back to the evidence behind it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Lineage,
});

function Lineage() {
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const q = useImproveControl(orgId);
  const d = q.data;
  return (
    <AppShell live title="Version family tree" subtitle="Each version, the version it came from, and the evidence that justified it.">
      {!orgId ? <NoOrg loading={loading} /> : !d ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-4 font-mono text-[11px]">
              <Link to="/app/improve" className="text-runtime hover:underline">← Improve</Link>
              <Link to="/app/control-room" className="text-runtime hover:underline">Control room</Link>
            </div>
            <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />
          </div>
          {d.agents.filter((a) => d.versions.some((v) => v.agent_id === a.id)).length === 0 && (
            <Panel title="No versions yet"><p className="text-sm text-muted-foreground">Create a version on an agent's page to start its family tree.</p></Panel>
          )}
          {d.agents.map((a) => {
            const vs = d.versions.filter((v) => v.agent_id === a.id);
            if (!vs.length) return null;
            const roots = vs.filter((v) => !v.parent_version_id || !vs.some((x) => x.id === v.parent_version_id));
            return (
              <Panel key={a.id} title={a.name} className="mb-6">
                <ul>{roots.map((r) => <Node key={r.id} v={r} all={vs} d={d} live={a.active_version_id} depth={0} />)}</ul>
              </Panel>
            );
          })}
        </>
      )}
    </AppShell>
  );
}

function Node({ v, all, d, live, depth }: { v: CRVersion; all: CRVersion[]; d: ControlData; live: string | null; depth: number }) {
  const kids = all.filter((x) => x.parent_version_id === v.id);
  const cand = d.candidates.find((c) => c.saved_version_id === v.id);
  const ev = cand && d.decisions.find((x) => x.candidate_id === cand.id && x.kind === "EVALUATION");
  const hu = cand && d.decisions.find((x) => x.candidate_id === cand.id && x.kind === "HUMAN");
  const ro = d.rollouts.find((r) => r.version_id === v.id);
  const st = perVersion(d.tasks).get(v.id);
  return (
    <li className="relative border-l border-primary/40 pl-5" style={{ marginLeft: depth ? 12 : 0 }}>
      <span className={`absolute top-3 -left-[6px] h-[11px] w-[11px] rounded-full ${v.id === live ? "bg-verified" : "bg-primary/60"}`} />
      <div className="py-2">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tracking-[0.12em]">
          <span>v{v.version_number}</span>
          {v.id === live && <StatusCapsule tone="verified">LIVE</StatusCapsule>}
          <span className="text-muted-foreground">{v.source} · {v.model_identifier ?? "tier model"} / {v.reasoning_effort ?? "tier"}</span>
          {st && <span className="text-muted-foreground">· {st.runs} runs · {fmtUsd(st.cost / st.runs)}/run · {Math.round(st.lat / st.runs)}ms</span>}
        </div>
        {v.change_notes && <p className="mt-1 text-xs text-muted-foreground">{v.change_notes}</p>}
        <div className="mt-1 flex flex-wrap gap-2 text-[11px]">
          {cand && <span className="text-improve">from change: "{cand.title}" ({cand.origin})</span>}
          {ev && <Link to="/app/improve/experiments/$id" params={{ id: ev.experiment_id }}><StatusCapsule tone={ev.verdict === "ACCEPT" ? "verified" : ev.verdict === "REJECT" ? "blocked" : "attention"}>test: {ev.verdict}</StatusCapsule></Link>}
          {hu && <StatusCapsule tone={hu.verdict === "APPROVED" ? "verified" : "blocked"}>human: {hu.verdict}</StatusCapsule>}
          {ro && <StatusCapsule tone={ro.status === "PROMOTED" ? "verified" : ro.status === "ROLLED_BACK" ? "blocked" : "runtime"}>rollout: {ro.status.replace("_", " ")}</StatusCapsule>}
        </div>
      </div>
      {kids.length > 0 && <ul>{kids.map((k) => <Node key={k.id} v={k} all={all} d={d} live={live} depth={depth + 1} />)}</ul>}
    </li>
  );
}
