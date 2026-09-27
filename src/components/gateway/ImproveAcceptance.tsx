import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { btnGhost, btnPrimary } from "@/lib/registry";
import { decideCandidate, evaluateExperiment } from "@/lib/improve.functions";
import { DEFAULT_POLICY, type Gate, type Policy } from "@/lib/improve/evaluate";

const vTone = (v: string) => (v === "ACCEPT" || v === "APPROVED" ? "verified" : v === "INCONCLUSIVE" ? "attention" : "blocked") as any;

export function AcceptancePanel({ experimentId, candidateId, agentId, orgId, finished, isAdmin }: { experimentId: string; candidateId: string; agentId: string; orgId: string; finished: boolean; isAdmin: boolean }) {
  const qc = useQueryClient();
  const evaluate = useServerFn(evaluateExperiment), decide = useServerFn(decideCandidate);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const q = useQuery({
    queryKey: ["acceptance", candidateId],
    queryFn: async () => {
      const [d, p] = await Promise.all([
        supabase.from("acceptance_decisions").select("*").eq("candidate_id", candidateId).order("created_at", { ascending: false }),
        supabase.from("acceptance_policies").select("*").eq("agent_id", agentId).maybeSingle(),
      ]);
      return { decisions: d.data ?? [], policy: p.data as (Policy & { agent_id: string }) | null };
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["acceptance", candidateId] }); qc.invalidateQueries({ queryKey: ["experiment"] }); };
  const run = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); try { await fn(); toast.success(ok); refresh(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } };
  const ev = q.data?.decisions.find((x) => x.kind === "EVALUATION");
  const human = q.data?.decisions.find((x) => x.kind === "HUMAN");
  const policy = { ...DEFAULT_POLICY, ...(q.data?.policy ?? {}) } as Policy;
  const s = ev?.scores as any;

  return (
    <>
      <Panel title="Scoring against the acceptance rules" className="mt-6">
        <div className="flex flex-wrap items-center gap-2">
          {ev ? <StatusCapsule tone={vTone(ev.verdict)}>{ev.verdict}</StatusCapsule> : <span className="mono-label">not scored yet</span>}
          {human && <StatusCapsule tone={vTone(human.verdict)}>{human.verdict === "APPROVED" ? "APPROVED BY ADMIN" : "DECLINED BY ADMIN"}</StatusCapsule>}
          <button className={btnPrimary} disabled={!finished || busy} onClick={() => run(() => evaluate({ data: { experimentId } }), "Scored")}>{ev ? "Score again" : "Score this test"}</button>
          {!finished && <span className="text-xs text-muted-foreground">Finish the replay test first.</span>}
        </div>
        {ev && (
          <>
            <p className="mt-3 text-sm">Quality score <b>{s.quality}/100</b> · cost {Math.round(s.cost_delta_pct)}% · speed {Math.round(s.latency_delta_pct)}% · {s.pairs} paired runs. <span className="text-muted-foreground">Fixed rule checks only — no AI judges this.</span></p>
            <ul className="mt-3 space-y-1">
              {(ev.gates as Gate[]).map((g) => (
                <li key={g.gate} className="flex flex-wrap gap-2 text-sm">
                  <span className={g.pass ? "text-verified" : "text-blocked"}>{g.pass ? "✓" : "✗"}</span>
                  <span className="font-mono text-[11px]">{g.kind === "HARD" ? "MUST PASS" : "TRADE-OFF"}</span>
                  <span>{g.gate}</span><span className="text-muted-foreground">— {g.detail}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">ACCEPT = every must-pass rule and every trade-off passes. One failed trade-off = INCONCLUSIVE; any failed must-pass rule or two trade-offs = REJECT.</p>
            {isAdmin && ev.verdict === "ACCEPT" && !human && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <input className="min-w-[240px] flex-1 rounded border border-border bg-background px-2 py-1 text-sm" placeholder="Approval note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
                <button className={btnPrimary} disabled={busy} onClick={() => run(() => decide({ data: { experimentId, approve: true, note } }), "Approved — you can now save it as a version")}>Approve</button>
                <button className={btnGhost} disabled={busy} onClick={() => run(() => decide({ data: { experimentId, approve: false, note } }), "Declined")}>Decline</button>
              </div>
            )}
          </>
        )}
      </Panel>
      <PolicyEditor agentId={agentId} orgId={orgId} policy={policy} exists={!!q.data?.policy} isAdmin={isAdmin} onSaved={refresh} />
    </>
  );
}

const FIELDS: { k: keyof Policy; label: string; step?: number }[] = [
  { k: "min_runs", label: "minimum paired runs" },
  { k: "max_extra_failures", label: "extra failures allowed" },
  { k: "min_agreement", label: "minimum agreement (0–1)", step: 0.05 },
  { k: "max_cost_increase_pct", label: "max cost increase %" },
  { k: "max_latency_increase_pct", label: "max slow-down %" },
  { k: "max_length_change_pct", label: "max answer length change %" },
];
const TOGGLES: { k: keyof Policy; label: string }[] = [
  { k: "require_json_if_baseline_json", label: "JSON answers must stay JSON" },
  { k: "require_improvement", label: "must be cheaper, faster or more reliable" },
  { k: "require_human_approval", label: "an admin must approve before saving" },
];

function PolicyEditor({ agentId, orgId, policy, exists, isAdmin, onSaved }: { agentId: string; orgId: string; policy: Policy; exists: boolean; isAdmin: boolean; onSaved: () => void }) {
  const [p, setP] = useState<Policy | null>(null);
  const cur = p ?? policy;
  const save = async () => {
    const row = { ...cur, agent_id: agentId, organization_id: orgId };
    const { error } = exists ? await supabase.from("acceptance_policies").update(row).eq("agent_id", agentId) : await supabase.from("acceptance_policies").insert(row);
    if (error) toast.error(error.message); else { toast.success("Acceptance rules saved"); setP(null); onSaved(); }
  };
  return (
    <Panel title={`Acceptance rules for this agent${exists ? "" : " · defaults"}`} className="mt-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {FIELDS.map((f) => (
          <label key={f.k} className="text-sm"><span className="mono-label block">{f.label}</span>
            <input type="number" step={f.step ?? 1} disabled={!isAdmin} className="mt-1 w-full rounded border border-border bg-background px-2 py-1" value={Number(cur[f.k])} onChange={(e) => setP({ ...cur, [f.k]: Number(e.target.value) })} />
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-4">
        {TOGGLES.map((t) => (
          <label key={t.k} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!isAdmin} checked={Boolean(cur[t.k])} onChange={(e) => setP({ ...cur, [t.k]: e.target.checked })} />{t.label}</label>
        ))}
      </div>
      {isAdmin ? <button className={`${btnPrimary} mt-3`} disabled={!p} onClick={save}>Save rules</button> : <p className="mt-3 text-xs text-muted-foreground">Only admins can change these rules.</p>}
    </Panel>
  );
}
