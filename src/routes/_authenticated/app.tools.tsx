import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { AppShell } from "@/components/gateway/AppShell";
import { NoOrg, OrgPicker, ReadOnlyNote } from "@/components/gateway/OrgPicker";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast } from "@/lib/org-queries";
import { btnGhost, btnPrimary, inputCls, useCurrentOrg } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/tools")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Tools — FORTUNE//GATEWAY" },
      { name: "description", content: "Tool registry with risk classes, agent-contract enforcement and human approval for irreversible actions." },
      { property: "og:title", content: "Tools — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Tool registry, risk classes and human approvals." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ToolsPage,
});

const RISK: Record<string, string> = {
  R0: "Read-only — runs straight away",
  R1: "Low-risk write — runs straight away",
  R2: "Sensitive — only if the agent's contract allows it",
  R3: "Irreversible — always needs human approval",
};
const riskTone = (r: string) => (r === "R3" ? "blocked" : r === "R2" ? "attention" : "verified") as "blocked" | "attention" | "verified";
const decisionTone = (d: string) => (d === "ALLOWED" || d === "APPROVED" ? "verified" : d === "PENDING_APPROVAL" ? "attention" : "blocked") as "verified" | "attention" | "blocked";

type CallParties = { tenant_ref: string | null; actor_ref: string | null; approver_ref: string | null; approval_channel: string | null };
/** Who asked, on behalf of which tenant. Blank for calls that were not made for a tenant. */
const requester = (c: CallParties) => (c.tenant_ref ? `${c.actor_ref ?? "not recorded"} · tenant ${c.tenant_ref}` : "—");
const decider = (c: CallParties) =>
  c.approval_channel === "DELEGATED" ? `${c.approver_ref ?? "not recorded"} · tenant supervisor` : c.approval_channel === "GATEWAY_ADMIN" ? "Gateway admin" : "—";

const schema = z.object({
  name: z.string().trim().min(2, "Name needs at least 2 characters").max(80),
  slug: z.string().trim().min(2).max(60).regex(/^[a-z0-9-_.]+$/, "Slug: lowercase letters, numbers, - _ ."),
  risk_class: z.enum(["R0", "R1", "R2", "R3"]),
  description: z.string().max(500).optional(),
});

function ToolsPage() {
  const qc = useQueryClient();
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const isAdmin = atLeast(role, "ADMIN");
  const [form, setForm] = useState({ name: "", slug: "", risk_class: "R0", description: "" });
  const [err, setErr] = useState<string | null>(null);

  const tools = useQuery({
    queryKey: ["tools", orgId], enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("tools").select("id, name, slug, risk_class, status, description").eq("organization_id", orgId).order("name");
      if (error) throw error; return data ?? [];
    },
  });
  const calls = useQuery({
    queryKey: ["tool-calls", orgId], enabled: !!orgId, refetchInterval: 10000,
    queryFn: async () => {
      const { data, error } = await supabase.from("tool_executions").select("id, decision, reason, risk_class, created_at, trace_id, tenant_ref, actor_ref, approver_ref, approval_channel, tools(slug), agents(slug)")
        .eq("organization_id", orgId).order("created_at", { ascending: false }).limit(100);
      if (error) throw error; return data ?? [];
    },
  });

  async function add(e: FormEvent) {
    e.preventDefault();
    const p = schema.safeParse(form);
    if (!p.success) return setErr(p.error.issues[0]?.message ?? "Check the form");
    setErr(null);
    const { error } = await supabase.from("tools").insert({ ...p.data, description: p.data.description || null, organization_id: orgId });
    if (error) setErr(error.code === "23505" ? "A tool with this slug already exists." : error.message);
    else setForm({ name: "", slug: "", risk_class: "R0", description: "" });
    qc.invalidateQueries({ queryKey: ["tools"] });
  }
  async function toggle(id: string, status: string) {
    const { error } = await supabase.from("tools").update({ status: status === "ACTIVE" ? "DISABLED" : "ACTIVE" }).eq("id", id);
    if (error) setErr(error.message);
    qc.invalidateQueries({ queryKey: ["tools"] });
  }
  async function decide(id: string, approve: boolean) {
    const { error } = await supabase.rpc("decide_tool_execution", { _id: id, _approve: approve });
    if (error) setErr(error.message);
    qc.invalidateQueries({ queryKey: ["tool-calls"] });
  }

  const pending = (calls.data ?? []).filter((c) => c.decision === "PENDING_APPROVAL");

  return (
    <AppShell live title="Tools" subtitle="Your application runs the tool; the Gateway decides whether it may, and records every call.">
      {!orgId ? <NoOrg loading={loading} /> : (
        <div className="space-y-4">
          <div className="flex justify-end"><OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} /></div>
          {err && <p className="text-sm text-blocked">{err}</p>}

          <Panel title={`Waiting for approval (${pending.length})`}>
            {!pending.length ? <p className="text-sm text-muted-foreground">Nothing waiting. R3 tool calls appear here for an admin to approve or reject. Calls made for a tenant can also be decided by that tenant's supervisor.</p> : (
              <DataTable
                columns={["when", "tool", "agent", "requested by", "reason", ""]}
                rows={pending.map((c) => [
                  new Date(c.created_at).toLocaleString(), c.tools?.slug ?? "—", c.agents?.slug ?? "—", requester(c), c.reason,
                  isAdmin ? (
                    <div key="a" className="flex gap-2">
                      <button className={btnPrimary} onClick={() => decide(c.id, true)}>Approve</button>
                      <button className={btnGhost} onClick={() => decide(c.id, false)}>Reject</button>
                    </div>
                  ) : <span key="a" className="text-xs text-muted-foreground">admin decides</span>,
                ])}
              />
            )}
          </Panel>

          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <Panel title={`Tools (${tools.data?.length ?? 0})`}>
              {!tools.data?.length ? <p className="text-sm text-muted-foreground">No tools yet.</p> : (
                <DataTable
                  columns={["tool", "risk", "status", ""]}
                  rows={tools.data.map((t) => [
                    <div key="n"><div className="text-foreground">{t.name}</div><div className="text-muted-foreground">{t.slug}</div></div>,
                    <div key="r"><StatusCapsule tone={riskTone(t.risk_class)}>{t.risk_class}</StatusCapsule><div className="mt-1 text-xs text-muted-foreground">{RISK[t.risk_class]}</div></div>,
                    t.status,
                    isAdmin ? <button key="t" className={btnGhost} onClick={() => toggle(t.id, t.status)}>{t.status === "ACTIVE" ? "Disable" : "Enable"}</button> : null,
                  ])}
                />
              )}
            </Panel>
            <Panel title="Add tool">
              {!isAdmin ? <ReadOnlyNote /> : (
                <form onSubmit={add} className="space-y-2">
                  <input className={inputCls + " w-full"} placeholder="Name, e.g. Refund order" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Tool name" />
                  <input className={inputCls + " w-full"} placeholder="Slug, e.g. refund-order" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} aria-label="Tool slug" />
                  <select className={inputCls + " w-full"} value={form.risk_class} onChange={(e) => setForm({ ...form, risk_class: e.target.value })} aria-label="Risk class">
                    {Object.entries(RISK).map(([k, v]) => <option key={k} value={k}>{k} · {v}</option>)}
                  </select>
                  <textarea className={inputCls + " w-full"} placeholder="What it does (optional)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} aria-label="Description" />
                  <button className={btnPrimary + " w-full"}>Add tool</button>
                </form>
              )}
            </Panel>
          </div>

          <Panel title="Recent tool calls">
            {!calls.data?.length ? <p className="text-sm text-muted-foreground">No tool calls yet. Send one to POST /v1/tools/execute.</p> : (
              <DataTable
                columns={["when", "tool", "risk", "agent", "requested by", "decision", "decided by", "reason"]}
                rows={calls.data.map((c) => [
                  new Date(c.created_at).toLocaleString(), c.tools?.slug ?? "—", c.risk_class, c.agents?.slug ?? "—", requester(c),
                  <StatusCapsule key="d" tone={decisionTone(c.decision)}>{c.decision}</StatusCapsule>, decider(c), c.reason,
                ])}
              />
            )}
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
