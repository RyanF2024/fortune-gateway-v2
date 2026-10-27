import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { Metric, Panel } from "@/components/gateway/primitives";
import { AgentVersionsPanel } from "@/components/gateway/AgentVersionsPanel";
import { RolloutPanel } from "@/components/gateway/RolloutPanel";
import { supabase } from "@/integrations/supabase/client";
import { atLeast, myOrgsQuery } from "@/lib/org-queries";
import { AUTONOMY, AUTONOMY_INFO, btnGhost, btnPrimary, inputCls, statusTone, type AgentStatus, type Autonomy } from "@/lib/registry";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/app/agents/$id")({
  staticData: { sitemap: false },
  head: () => ({
    meta: pageMeta({ title: "Agent versions & evidence — FORTUNE//GATEWAY", description: "Inspect agent contracts, immutable versions and an evidence-based evaluation matrix with separate assurance, outcome and release states.", noindex: true }),
  }),
  component: AgentDetail,
});

const LISTS = [
  ["allowed_tools", "Allowed tools"],
  ["forbidden_tools", "Forbidden tools"],
  ["allowed_data_domains", "Allowed data domains"],
  ["forbidden_data_domains", "Forbidden data domains"],
  ["human_approval_requirements", "Needs human approval for"],
  ["irreversible_actions", "Irreversible actions"],
] as const;
type ListKey = (typeof LISTS)[number][0];
type Contract = Record<ListKey, string> & { assurance_profile: string };

const toText = (a: string[] | undefined) => (a ?? []).join("\n");
const toList = (s: string) => Array.from(new Set(s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean))).slice(0, 50);

function AgentDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const orgs = useQuery(myOrgsQuery);
  const agent = useQuery({
    queryKey: ["agent", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("agents").select("*, applications(id, name), agent_contracts(*)").eq("id", id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const [purpose, setPurpose] = useState("");
  const [op, setOp] = useState<Autonomy>("L1");
  const [imp, setImp] = useState<Autonomy>("L1");
  const [c, setC] = useState<Contract>({ allowed_tools: "", forbidden_tools: "", allowed_data_domains: "", forbidden_data_domains: "", human_approval_requirements: "", irreversible_actions: "", assurance_profile: "standard" });
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  useEffect(() => {
    const a = agent.data;
    if (!a) return;
    setPurpose(a.purpose);
    setOp(a.operational_autonomy_level);
    setImp(a.improvement_autonomy_level);
    const k = a.agent_contracts;
    setC({
      allowed_tools: toText(k?.allowed_tools),
      forbidden_tools: toText(k?.forbidden_tools),
      allowed_data_domains: toText(k?.allowed_data_domains),
      forbidden_data_domains: toText(k?.forbidden_data_domains),
      human_approval_requirements: toText(k?.human_approval_requirements),
      irreversible_actions: toText(k?.irreversible_actions),
      assurance_profile: k?.assurance_profile ?? "standard",
    });
  }, [agent.data]);

  const role = orgs.data?.find((o) => o.id === agent.data?.organization_id)?.role;
  const canEdit = atLeast(role, "DEVELOPER");

  function validate(): string | null {
    const allowed = toList(c.allowed_tools), forbidden = toList(c.forbidden_tools);
    const clash = allowed.filter((t) => forbidden.includes(t));
    if (clash.length) return `A tool can't be both allowed and forbidden: ${clash.join(", ")}`;
    const ad = toList(c.allowed_data_domains), fd = toList(c.forbidden_data_domains);
    const clash2 = ad.filter((t) => fd.includes(t));
    if (clash2.length) return `A data domain can't be both allowed and forbidden: ${clash2.join(", ")}`;
    if (toList(c.irreversible_actions).length && op >= "L4" && !toList(c.human_approval_requirements).length)
      return "Agents at L4+ with irreversible actions must list what needs human approval.";
    if (purpose.trim().length < 10) return "Purpose needs at least 10 characters.";
    return null;
  }

  async function save() {
    const v = validate();
    if (v) return setMsg({ ok: false, t: v });
    const a = agent.data!;
    const { error: e1 } = await supabase.from("agents").update({ purpose: purpose.trim(), operational_autonomy_level: op, improvement_autonomy_level: imp }).eq("id", id);
    const contract = {
      agent_id: id,
      organization_id: a.organization_id,
      assurance_profile: c.assurance_profile,
      ...Object.fromEntries(LISTS.map(([k]) => [k, toList(c[k])])),
    } as { agent_id: string; organization_id: string; assurance_profile: string } & Record<ListKey, string[]>;
    const { error: e2 } = await supabase.from("agent_contracts").upsert(contract);
    const err = e1 ?? e2;
    setMsg(err ? { ok: false, t: err.message } : { ok: true, t: "Saved. Enforcement of the contract arrives with the runtime." });
    qc.invalidateQueries({ queryKey: ["agent", id] });
    qc.invalidateQueries({ queryKey: ["agents"] });
  }

  async function setStatus(s: AgentStatus) {
    const { error } = await supabase.from("agents").update({ status: s }).eq("id", id);
    if (error) setMsg({ ok: false, t: error.message });
    qc.invalidateQueries({ queryKey: ["agent", id] });
  }

  if (agent.isLoading) return <AppShell live title="Agent"><p className="mono-label">loading…</p></AppShell>;
  if (!agent.data)
    return <AppShell live title="Agent"><p className="text-sm text-muted-foreground">Not found, or you don't have access. <Link to="/app/agents" className="text-runtime underline">Back to agents</Link></p></AppShell>;
  const a = agent.data;

  return (
    <AppShell live title={a.name} subtitle={`Agent in ${a.applications?.name ?? "application"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/app/agents" className="mono-label hover:text-foreground">← agents</Link>
        {canEdit && (
          <div className="flex gap-2">
            {a.status !== "ACTIVE" && a.status !== "ARCHIVED" && <button className={btnGhost} onClick={() => setStatus("ACTIVE")}>Activate</button>}
            {a.status === "ACTIVE" && <button className={btnGhost} onClick={() => setStatus("PAUSED")}>Pause</button>}
            {a.status === "ARCHIVED" && <button className={btnGhost} onClick={() => setStatus("DRAFT")}>Restore as draft</button>}
            {a.status !== "ARCHIVED" && <button className={btnGhost} onClick={() => confirm("Archive this agent?") && setStatus("ARCHIVED")}>Archive</button>}
          </div>
        )}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="status" value={a.status} tone={statusTone(a.status)} />
        <Metric label="operational autonomy" value={a.operational_autonomy_level} note={AUTONOMY_INFO[a.operational_autonomy_level]} />
        <Metric label="improvement autonomy" value={a.improvement_autonomy_level} note={AUTONOMY_INFO[a.improvement_autonomy_level]} />
        <Metric label="live version" value={a.active_version_id ? "SET" : "NONE"} tone={a.active_version_id ? "verified" : "attention"} note="tools contract enforced at runtime" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Purpose & autonomy">
          <div className="space-y-3">
            <textarea className={inputCls + " w-full"} rows={4} value={purpose} disabled={!canEdit} onChange={(e) => setPurpose(e.target.value)} aria-label="Purpose" maxLength={1000} />
            {([["operational", op, setOp], ["improvement", imp, setImp]] as const).map(([label, val, set]) => (
              <label key={label} className="block">
                <span className="mono-label">{label} autonomy</span>
                <select className={inputCls + " w-full"} value={val} disabled={!canEdit} onChange={(e) => set(e.target.value as Autonomy)}>
                  {AUTONOMY.map((l) => <option key={l} value={l}>{l} — {AUTONOMY_INFO[l]}</option>)}
                </select>
              </label>
            ))}
            <label className="block">
              <span className="mono-label">assurance profile</span>
              <select className={inputCls + " w-full"} value={c.assurance_profile} disabled={!canEdit} onChange={(e) => setC({ ...c, assurance_profile: e.target.value })}>
                {["standard", "strict", "regulated"].map((p) => <option key={p}>{p}</option>)}
              </select>
            </label>
          </div>
        </Panel>
        <Panel title="Contract">
          <p className="mb-3 font-mono text-[11px] text-muted-foreground">One item per line.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {LISTS.map(([k, label]) => (
              <label key={k} className="block">
                <span className="mono-label">{label}</span>
                <textarea className={inputCls + " w-full text-xs"} rows={3} value={c[k]} disabled={!canEdit} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
              </label>
            ))}
          </div>
        </Panel>
      </div>
      {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-verified" : "text-blocked"}`}>{msg.t}</p>}
      {canEdit && <button className={btnPrimary + " mt-3"} onClick={save}>Save agent & contract</button>}
      <AgentVersionsPanel agentId={id} activeId={a.active_version_id} canEdit={canEdit} canActivate={atLeast(role, "ADMIN")} />
      <RolloutPanel agentId={id} activeId={a.active_version_id} canManage={atLeast(role, "ADMIN")} />
    </AppShell>
  );
}
