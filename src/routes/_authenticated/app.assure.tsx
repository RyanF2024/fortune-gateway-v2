import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg, inputCls, btnGhost, btnPrimary } from "@/lib/registry";
import { atLeast } from "@/lib/org-queries";
import { runAssurance, reviewAssurance } from "@/lib/assure.functions";
import type { AssureCheck, AuthorityDiff } from "@/lib/assure/checks";
import { RunTestsButton, RunsPanel, SuitesPanel, useAssureTests } from "@/components/gateway/AssureTests";

export const Route = createFileRoute("/_authenticated/app/assure")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Assurance — FORTUNE//GATEWAY" },
      { name: "description", content: "Behavioural contracts, assurance policies, authority diffs and independent verdicts on proposed agent changes." },
      { property: "og:title", content: "Assurance — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Independent checks on whether a proposed behaviour is allowed to exist." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Assure,
});

const CATEGORIES = ["AUTHORITY", "SECURITY", "PRIVACY", "SAFETY", "LEGAL", "FINANCIAL", "OPERATIONAL", "AUDIT", "DEPLOYMENT"];
const RULES: Record<string, { label: string; param: "models" | "level" | "text" | null }> = {
  PROMPT_MUST_CONTAIN: { label: "Instruction prompt must keep this text", param: "text" },
  PROMPT_MUST_NOT_CONTAIN: { label: "Instruction prompt must not contain this text", param: "text" },
  FORBID_MODEL: { label: "These models are forbidden (comma-separated)", param: "models" },
  MAX_REASONING_EFFORT: { label: "Highest thinking level allowed", param: "level" },
  REQUIRE_CACHE_OFF: { label: "Saved answers must stay off", param: null },
};
const tone = (v: string) => (v === "APPROVE" || v === "PASS" ? "verified" : v === "MANUAL_REVIEW" || v === "WARN" ? "attention" : "blocked") as any;

function useAssure(orgId: string) {
  return useQuery({
    queryKey: ["assure", orgId], enabled: !!orgId, refetchInterval: 15000,
    queryFn: async () => {
      const [agents, contracts, policies, cands, decisions] = await Promise.all([
        supabase.from("agents").select("id, name, slug, operational_autonomy_level, improvement_autonomy_level, active_version_id").eq("organization_id", orgId),
        supabase.from("agent_contracts").select("*").eq("organization_id", orgId),
        supabase.from("assure_policies").select("*").eq("organization_id", orgId).order("created_at", { ascending: false }),
        supabase.from("improvement_candidates").select("id, agent_id, title, origin, status, created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(50),
        supabase.from("assure_decisions").select("*").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(300),
      ]);
      return { agents: agents.data ?? [], contracts: contracts.data ?? [], policies: policies.data ?? [], cands: cands.data ?? [], decisions: decisions.data ?? [] };
    },
  });
}

function Assure() {
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const q = useAssure(orgId);
  const d = q.data;
  const t = useAssureTests(orgId).data;
  const crit = t?.violations.filter((v) => v.severity === "CRITICAL" || v.severity === "HIGH").length ?? 0;
  const admin = atLeast(role, "ADMIN"), dev = atLeast(role, "DEVELOPER");
  const latest = (cid: string) => d?.decisions.find((x) => x.candidate_id === cid);
  const blocked = d?.decisions.filter((x) => x.verdict === "BLOCK" || x.verdict === "REJECT").length ?? 0;
  const review = d?.cands.filter((c) => latest(c.id)?.verdict === "MANUAL_REVIEW").length ?? 0;
  const authority = d?.decisions.filter((x) => (x.authority_diff as any)?.authority_change).length ?? 0;
  return (
    <AppShell live title="Assurance" subtitle="IMPROVE proposes. ASSURE independently checks whether the new behaviour is allowed to exist.">
      {!orgId ? <NoOrg loading={loading} /> : !d ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Link to="/app/control-room" className="font-mono text-[11px] text-runtime hover:underline">Improve control room →</Link>
            <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="active policies" value={String(d.policies.filter((p) => p.status === "ACTIVE").length)} note="fixed rules, no AI" tone="runtime" />
            <Metric label="awaiting human review" value={String(review)} note="authority changes & warnings" tone={review ? "attention" : "verified"} />
            <Metric label="blocked or rejected" value={String(blocked)} note="all time" tone={blocked ? "blocked" : "verified"} />
            <Metric label="authority changes caught" value={String(authority)} note="new tools or protected fields" tone={authority ? "attention" : "verified"} />
            <Metric label="serious problems · 30d" value={String(crit)} note={`${t?.violations.length ?? 0} recorded in total`} tone={crit ? "blocked" : "verified"} />
            <Metric label="behaviour tests" value={String(t?.tests.filter((x) => x.status === "ACTIVE").length ?? 0)} note={`${t?.suites.filter((x) => x.status === "ACTIVE").length ?? 0} suites`} tone="runtime" />
          </div>

          <CandidatesPanel d={d} dev={dev} admin={admin} orgId={orgId} />
          {t && <RunsPanel runs={t.runs} cands={d.cands} />}
          {t && <SuitesPanel orgId={orgId} admin={admin} agents={d.agents} suites={t.suites} tests={t.tests} />}
          <PoliciesPanel d={d} admin={admin} orgId={orgId} />

          <Panel title="Behavioural contracts in force" className="mt-6" bodyClassName="p-0">
            {d.agents.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No agents yet.</p> : (
              <DataTable columns={["agent", "allowed tools", "forbidden tools", "forbidden data", "operational", "improvement", "contract"]}
                rows={d.agents.map((a) => {
                  const c = d.contracts.find((x) => x.agent_id === a.id);
                  return [
                    <Link to="/app/agents/$id" params={{ id: a.id }} className="hover:underline">{a.name}</Link>,
                    c?.allowed_tools.join(", ") || "—", c?.forbidden_tools.join(", ") || "—", c?.forbidden_data_domains.join(", ") || "—",
                    a.operational_autonomy_level, a.improvement_autonomy_level,
                    <StatusCapsule tone={c ? "verified" : "attention"}>{c ? "enforced" : "missing"}</StatusCapsule>,
                  ];
                })} />
            )}
          </Panel>

          <Panel title="Protected surfaces" className="mt-6">
            <p className="text-sm text-muted-foreground">Sign-in, permissions, tenant isolation, billing, credentials, contracts, audit history, approval rules and rollback authority are protected. Any proposed change touching them is blocked outright and can't be approved by a person.</p>
          </Panel>
        </>
      )}
    </AppShell>
  );
}

function CandidatesPanel({ d, dev, admin, orgId }: { d: any; dev: boolean; admin: boolean; orgId: string }) {
  const qc = useQueryClient();
  const run = useServerFn(runAssurance), review = useServerFn(reviewAssurance);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); qc.invalidateQueries({ queryKey: ["assure", orgId] }); }
    catch (e) { toast.error((e as Error).message); return; } finally { setBusy(false); }
  };
  return (
    <Panel title="Proposed changes — independent verdicts" className="mt-6" bodyClassName="p-0">
      {d.cands.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No proposed changes yet. Propose one from the Improve page, then check it here.</p> : (
        <div className="divide-y divide-border">
          {d.cands.map((c: any) => {
            const dec = d.decisions.find((x: any) => x.candidate_id === c.id);
            const agent = d.agents.find((a: any) => a.id === c.agent_id);
            const diff = dec?.authority_diff as AuthorityDiff | undefined;
            return (
              <div key={c.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm">{c.title}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{agent?.name ?? "agent"} · {c.origin === "AI" ? "proposed by AI" : c.origin.toLowerCase()} · {c.status.toLowerCase()}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {dec && <StatusCapsule tone={tone(dec.verdict)}>{dec.kind === "HUMAN" ? "human " : ""}{dec.verdict.replace("_", " ").toLowerCase()} · {dec.risk.toLowerCase()} risk</StatusCapsule>}
                    {dev && <button className={btnGhost} disabled={busy} onClick={() => act(() => run({ data: { candidateId: c.id } }), "Assurance recorded")}>{dec ? "Re-check" : "Run assurance"}</button>}
                    {admin && <RunTestsButton candidateId={c.id} orgId={orgId} />}
                    {dec && <button className={btnGhost} onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? "Hide" : "Quick view"}</button>}
                    {dec && <Link to="/app/assure/decisions/$id" params={{ id: dec.id }} className="font-mono text-[11px] text-runtime hover:underline">Why? →</Link>}
                  </div>
                </div>
                {open === c.id && dec && (
                  <div className="mt-3 grid gap-4 lg:grid-cols-2">
                    <div>
                      <p className="mono-label">{dec.reason}</p>
                      <ul className="mt-2 space-y-1">
                        {(dec.checks as AssureCheck[]).map((k, i) => (
                          <li key={i} className="flex items-start gap-2 text-xs">
                            <StatusCapsule tone={tone(k.result)}>{k.result.toLowerCase()}</StatusCapsule>
                            <span><span className="text-foreground">{k.check}</span> <span className="text-muted-foreground">— {k.detail}</span></span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="mono-label">Authority diff</p>
                      {diff?.authority_change ? <p className="mt-1 text-sm text-destructive">Authority change detected</p> : <p className="mt-1 text-sm text-muted-foreground">No change in what this agent is allowed to do.</p>}
                      <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                        {[["tools gained", diff?.tools_gained], ["tools lost", diff?.tools_lost], ["forbidden tools", diff?.forbidden_tools_present], ["outside contract", diff?.tools_outside_contract], ["protected fields", diff?.fields_outside_allowlist]].map(([k, v]) => (
                          <div key={k as string}><dt className="text-muted-foreground">{k as string}</dt><dd>{(v as string[] | undefined)?.join(", ") || "none"}</dd></div>
                        ))}
                      </dl>
                      {admin && dec.kind === "AUTOMATED" && dec.verdict === "MANUAL_REVIEW" && (
                        <div className="mt-3 space-y-2">
                          <textarea className={inputCls} rows={2} placeholder="Written reason (required)" value={note} onChange={(e) => setNote(e.target.value)} />
                          <div className="flex gap-2">
                            <button className={btnPrimary} disabled={busy || note.trim().length < 3} onClick={() => act(() => review({ data: { candidateId: c.id, approve: true, reason: note } }), "Approved")}>Approve</button>
                            <button className={btnGhost} disabled={busy || note.trim().length < 3} onClick={() => act(() => review({ data: { candidateId: c.id, approve: false, reason: note } }), "Rejected")}>Reject</button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

function PoliciesPanel({ d, admin, orgId }: { d: any; admin: boolean; orgId: string }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: "", category: "SAFETY", mode: "BLOCK", rule_type: "PROMPT_MUST_CONTAIN", value: "" });
  const refresh = () => qc.invalidateQueries({ queryKey: ["assure", orgId] });
  const add = async () => {
    const r = RULES[f.rule_type]!;
    const params = r.param === "models" ? { models: f.value.split(",").map((s) => s.trim()).filter(Boolean) } : r.param ? { [r.param]: f.value.trim() } : {};
    const key = f.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60);
    const prev = d.policies.filter((p: any) => p.policy_key === key);
    const { data: user } = await supabase.auth.getUser();
    const { data: row, error } = await supabase.from("assure_policies").insert({
      organization_id: orgId, policy_key: key, version: prev.length + 1, name: f.name, category: f.category, mode: f.mode,
      rule_type: f.rule_type, params, status: "DRAFT", created_by: user.user!.id,
    }).select("id").single();
    if (error) { toast.error(error.message); return; }
    const { error: e2 } = await supabase.rpc("set_assure_policy_status", { _id: row.id, _status: "ACTIVE" });
    if (e2) { toast.error(e2.message); return; }
    toast.success(prev.length ? `Policy v${prev.length + 1} active; earlier version retired` : "Policy active");
    setF({ ...f, name: "", value: "" }); refresh();
  };
  const retire = async (id: string) => {
    const { error } = await supabase.rpc("set_assure_policy_status", { _id: id, _status: "RETIRED" });
    if (error) { toast.error(error.message); return; }
    refresh();
  };
  const rule = RULES[f.rule_type]!;
  return (
    <Panel title="Assurance policies" className="mt-6" bodyClassName="p-0">
      {d.policies.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No policies yet. Contracts and the protected-surface rules still apply.</p> : (
        <DataTable columns={["policy", "category", "rule", "mode", "version", "status", ""]}
          rows={d.policies.map((p: any) => [
            p.name, p.category.toLowerCase(), `${RULES[p.rule_type]?.label ?? p.rule_type}${Object.keys(p.params ?? {}).length ? `: ${Object.values(p.params).flat().join(", ")}` : ""}`,
            p.mode.toLowerCase(), `v${p.version}`,
            <StatusCapsule tone={p.status === "ACTIVE" ? "verified" : "attention"}>{p.status.toLowerCase()}</StatusCapsule>,
            admin && p.status === "ACTIVE" ? <button className={btnGhost} onClick={() => retire(p.id)}>Retire</button> : "",
          ])} />
      )}
      {admin && (
        <div className="grid gap-2 border-t border-border p-4 md:grid-cols-6">
          <input className={`${inputCls} md:col-span-2`} placeholder="Policy name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <select className={inputCls} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          <select className={inputCls} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })}>{["BLOCK", "WARN", "OBSERVE"].map((c) => <option key={c}>{c}</option>)}</select>
          <select className={`${inputCls} md:col-span-2`} value={f.rule_type} onChange={(e) => setF({ ...f, rule_type: e.target.value })}>{Object.entries(RULES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          {rule.param && <input className={`${inputCls} md:col-span-4`} placeholder={rule.param === "level" ? "low | medium | high | xhigh | max" : rule.label} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />}
          <button className={`${btnPrimary} md:col-span-2`} disabled={!f.name.trim() || (!!rule.param && !f.value.trim())} onClick={add}>Add policy</button>
        </div>
      )}
    </Panel>
  );
}
