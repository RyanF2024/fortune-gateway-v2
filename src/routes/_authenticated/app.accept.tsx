import { createFileRoute, Link } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AssureMonitorPanel } from "@/components/gateway/AssureMonitorPanel";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg } from "@/lib/registry";
import { atLeast } from "@/lib/org-queries";
import { RuleChangePreview } from "@/components/gateway/RuleChangePreview";

export const Route = createFileRoute("/_authenticated/app/accept")({
  staticData: { sitemap: false },
  head: () => ({
    meta: pageMeta({ title: "Acceptance — FORTUNE//GATEWAY", description: "Change requests and the acceptance rules that decide whether a change is authorized to ship.", ogDescription: "Change requests and acceptance rules.", noindex: true }),
  }),
  component: AcceptPage,
});

const CLASSES = ["PROMPT", "CONTEXT", "RETRIEVAL", "CACHE", "MODEL", "ROUTING", "TOOL_POLICY", "WORKFLOW", "AGENT_CONFIGURATION", "AUTHORITY_EXPANSION", "EXTERNAL_SIDE_EFFECT", "FINANCIAL", "SECURITY", "PROTECTED"];
const DEFAULT_RISK: Record<string, string> = { PROMPT: "LOW", CONTEXT: "LOW", CACHE: "LOW", RETRIEVAL: "MEDIUM", MODEL: "MEDIUM", ROUTING: "MEDIUM", TOOL_POLICY: "MEDIUM", WORKFLOW: "HIGH", AGENT_CONFIGURATION: "MEDIUM", AUTHORITY_EXPANSION: "HIGH", EXTERNAL_SIDE_EFFECT: "CRITICAL", FINANCIAL: "CRITICAL", SECURITY: "PROTECTED", PROTECTED: "PROTECTED" };
const RISKS = ["LOW", "MEDIUM", "HIGH", "CRITICAL", "PROTECTED"];
const MODES = ["SHADOW", "CANARY", "FULL"];
type Tone = "runtime" | "verified" | "blocked" | "attention";
const sTone = (s: string): Tone => (s === "REJECTED" ? "blocked" : s === "APPROVED" ? "verified" : s === "SUBMITTED" ? "runtime" : "attention");
const field = "rounded-sm border border-border bg-background px-2 py-1 text-sm";

function AcceptPage() {
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["accept", orgId], enabled: !!orgId,
    queryFn: async () => {
      const [r, p, a, v] = await Promise.all([
        supabase.from("accept_requests").select("*").eq("organization_id", orgId!).order("created_at", { ascending: false }).limit(200),
        supabase.from("accept_policies").select("*").eq("organization_id", orgId!).order("risk_class").order("version", { ascending: false }),
        supabase.from("agents").select("id, name").eq("organization_id", orgId!).order("name"),
        supabase.from("agent_versions").select("id, agent_id, version_number").eq("organization_id", orgId!).order("version_number", { ascending: false }).limit(500),
      ]);
      return { reqs: r.data ?? [], pols: p.data ?? [], agents: a.data ?? [], versions: v.data ?? [] };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["accept", orgId] });
  if (!loading && !orgs.length) return <AppShell title="Acceptance"><NoOrg loading={loading} /></AppShell>;
  const d = q.data;
  const agentName = (id: string) => d?.agents.find((a) => a.id === id)?.name ?? "—";
  const vNum = (id: string) => d?.versions.find((v) => v.id === id)?.version_number;
  const active = d?.pols.filter((p) => p.status === "ACTIVE") ?? [];
  const canDev = atLeast(role, "DEVELOPER");
  const canAdmin = atLeast(role, "ADMIN");

  return (
    <AppShell title="Acceptance" subtitle="Is this change authorized to ship? Fixed rules decide — nobody approves their own change." live>
      <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} />
      <Link to="/app/accept/control" className="mb-4 inline-block font-mono text-[11px] tracking-[0.16em] text-runtime uppercase hover:underline">Acceptance control room →</Link>
      <div className="grid gap-3 md:grid-cols-4">
        <Metric label="Change requests" value={String(d?.reqs.length ?? 0)} />
        <Metric label="Awaiting decision" value={String(d?.reqs.filter((r) => ["SUBMITTED", "NEEDS_EVIDENCE", "HUMAN_REVIEW"].includes(r.status)).length ?? 0)} tone="attention" />
        <Metric label="Refused" value={String(d?.reqs.filter((r) => r.status === "REJECTED").length ?? 0)} tone="blocked" />
        <Metric label="Active rules" value={String(active.length)} tone="verified" />
      </div>

      {canDev && d && <NewRequest orgId={orgId!} agents={d.agents} versions={d.versions} onDone={refresh} />}

      {orgId && <AssureMonitorPanel orgId={orgId} isAdmin={canAdmin} title="Drift on live versions" />}

      <Panel title="Change requests">
        {d?.reqs.length ? (
          <DataTable
            columns={["Agent", "Version", "Change", "Risk", "Rollout", "Status", "Submitted"]}
            rows={d.reqs.map((r) => [
              <Link to="/app/accept/requests/$id" params={{ id: r.id }} className="underline">{agentName(r.agent_id)}</Link>, vNum(r.version_id) ? `v${vNum(r.version_id)}` : "—", r.change_class, r.risk_class,
              `${r.deployment_mode} ${r.requested_traffic_percent}%`,
              <span title={r.status_reason ?? ""}><StatusCapsule tone={sTone(r.status)}>{r.status}</StatusCapsule></span>,
              new Date(r.created_at).toLocaleString(),
            ])}
          />
        ) : <p className="text-sm text-muted-foreground">No change requests yet.</p>}
      </Panel>

      <Panel title="Acceptance rules">
        {canAdmin && orgId && <NewPolicy orgId={orgId} onDone={refresh} />}
        {d?.pols.length ? (
          <DataTable
            columns={["Rule", "Risk", "Evidence", "People", "Rollout", "Evidence valid", "Status", ""]}
            rows={d.pols.map((p) => [
              `${p.policy_key} v${p.version}`, p.risk_class,
              `${p.required_performance ? "performance " : ""}${p.required_assurance ? `assurance ≥${p.minimum_assurance_level}` : ""}` || "none",
              p.human_approval ? `${p.dual_approval ? "2 × " : ""}${p.required_roles.join("/")}` : "rules only",
              `${p.allowed_modes.join("/")} ≤${p.max_traffic_percent}%`, `${p.evidence_max_age_hours}h`,
              <StatusCapsule tone={p.status === "ACTIVE" ? "verified" : "attention"}>{p.status}</StatusCapsule>,
              canAdmin && p.status === "ACTIVE" ? (
                <RuleChangePreview orgId={orgId!} kind="accept_policy" ruleId={p.id} label="retire" className="text-xs underline" onConfirm={async () => {
                  const { error } = await supabase.from("accept_policies").update({ status: "RETIRED" }).eq("id", p.id);
                  if (error) toast.error(error.message); else { toast.success("Rule retired"); refresh(); }
                }} />
              ) : null,
            ])}
          />
        ) : <p className="text-sm text-muted-foreground">No acceptance rules yet. Without a rule for a risk level, changes at that level can't be authorized.</p>}
      </Panel>
    </AppShell>
  );
}

function NewRequest({ orgId, agents, versions, onDone }: { orgId: string; agents: { id: string; name: string }[]; versions: { id: string; agent_id: string; version_number: number }[]; onDone: () => void }) {
  const [agent, setAgent] = useState(""); const [version, setVersion] = useState("");
  const [cls, setCls] = useState("PROMPT"); const [risk, setRisk] = useState("LOW");
  const [mode, setMode] = useState("CANARY"); const [pct, setPct] = useState(5); const [why, setWhy] = useState("");
  const vs = versions.filter((v) => v.agent_id === agent);
  const submit = async () => {
    const { data: u } = await supabase.auth.getUser();
    const { data, error } = await supabase.from("accept_requests").insert({
      organization_id: orgId, agent_id: agent, version_id: version, change_class: cls, risk_class: risk,
      deployment_mode: mode, requested_traffic_percent: pct, justification: why || null, requested_by: u.user!.id,
    }).select("status, status_reason").single();
    if (error) { toast.error(error.message); return; }
    data.status === "REJECTED" ? toast.error(data.status_reason ?? "Refused") : toast.success("Change request submitted");
    setWhy(""); onDone();
  };
  return (
    <Panel title="New change request">
      <div className="flex flex-wrap items-end gap-2 text-sm">
        <select className={field} value={agent} onChange={(e) => { setAgent(e.target.value); setVersion(""); }}>
          <option value="">Agent…</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select className={field} value={version} onChange={(e) => setVersion(e.target.value)} disabled={!agent}>
          <option value="">Version…</option>{vs.map((v) => <option key={v.id} value={v.id}>v{v.version_number}</option>)}
        </select>
        <select className={field} value={cls} onChange={(e) => { setCls(e.target.value); setRisk(DEFAULT_RISK[e.target.value] ?? "LOW"); }}>{CLASSES.map((c) => <option key={c}>{c}</option>)}</select>
        <select className={field} value={risk} onChange={(e) => setRisk(e.target.value)}>{RISKS.map((c) => <option key={c}>{c}</option>)}</select>
        <select className={field} value={mode} onChange={(e) => setMode(e.target.value)}>{MODES.map((c) => <option key={c}>{c}</option>)}</select>
        <input className={`${field} w-20`} type="number" min={0} max={100} value={pct} onChange={(e) => setPct(+e.target.value)} />
        <input className={`${field} min-w-64 flex-1`} placeholder="Why this change?" value={why} onChange={(e) => setWhy(e.target.value)} />
        <button className="rounded-sm bg-primary px-3 py-1 text-primary-foreground disabled:opacity-50" disabled={!agent || !version} onClick={submit}>Submit</button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Security and protected changes are refused automatically. Financial and outside-action changes are raised to critical; authority expansion to at least high.</p>
    </Panel>
  );
}

function NewPolicy({ orgId, onDone }: { orgId: string; onDone: () => void }) {
  const [key, setKey] = useState(""); const [risk, setRisk] = useState("LOW");
  const [level, setLevel] = useState("A1"); const [human, setHuman] = useState(false); const [dual, setDual] = useState(false);
  const [roles, setRoles] = useState("ADMIN"); const [modes, setModes] = useState("SHADOW,CANARY");
  const [maxPct, setMaxPct] = useState(25); const [hours, setHours] = useState(168); const [banned, setBanned] = useState("");
  const [perf, setPerf] = useState(true); const [assure, setAssure] = useState(true);
  const list = (s: string) => s.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean);
  const save = async () => {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("accept_policies").insert({
      organization_id: orgId, policy_key: key.trim().toUpperCase().replace(/\s+/g, "_"), risk_class: risk,
      required_performance: perf, required_assurance: assure, minimum_assurance_level: level,
      human_approval: human, dual_approval: human && dual, required_roles: list(roles), allowed_modes: list(modes),
      max_traffic_percent: maxPct, evidence_max_age_hours: hours, prohibited_change_classes: list(banned), created_by: u.user!.id,
    });
    if (error) { toast.error(error.message); return; }
    toast.success("Rule saved (earlier version retired)"); setKey(""); onDone();
  };
  return (
    <div className="mb-4 flex flex-wrap items-end gap-2 border-b border-border pb-4 text-sm">
      <input className={field} placeholder="Rule name, e.g. HIGH_RISK_PROD" value={key} onChange={(e) => setKey(e.target.value)} />
      <select className={field} value={risk} onChange={(e) => setRisk(e.target.value)}>{RISKS.slice(0, 4).map((c) => <option key={c}>{c}</option>)}</select>
      <label className="flex items-center gap-1"><input type="checkbox" checked={perf} onChange={(e) => setPerf(e.target.checked)} />performance</label>
      <label className="flex items-center gap-1"><input type="checkbox" checked={assure} onChange={(e) => setAssure(e.target.checked)} />assurance</label>
      <select className={field} value={level} onChange={(e) => setLevel(e.target.value)}>{["A1", "A2", "A3", "A4"].map((c) => <option key={c}>{c}</option>)}</select>
      <label className="flex items-center gap-1"><input type="checkbox" checked={human} onChange={(e) => setHuman(e.target.checked)} />person approves</label>
      <label className="flex items-center gap-1"><input type="checkbox" checked={dual} disabled={!human} onChange={(e) => setDual(e.target.checked)} />two people</label>
      <input className={`${field} w-36`} title="Roles that may approve" value={roles} onChange={(e) => setRoles(e.target.value)} />
      <input className={`${field} w-36`} title="Allowed rollout modes" value={modes} onChange={(e) => setModes(e.target.value)} />
      <input className={`${field} w-20`} type="number" title="Max traffic %" value={maxPct} onChange={(e) => setMaxPct(+e.target.value)} />
      <input className={`${field} w-20`} type="number" title="Evidence valid (hours)" value={hours} onChange={(e) => setHours(+e.target.value)} />
      <input className={`${field} w-48`} placeholder="Banned change types (comma)" value={banned} onChange={(e) => setBanned(e.target.value)} />
      <RuleChangePreview orgId={orgId} kind="accept_policy" ruleId={null} label="Add rule" className="rounded-sm bg-primary px-3 py-1 text-primary-foreground disabled:opacity-50" disabled={!key.trim()} onConfirm={save} />
    </div>
  );
}
