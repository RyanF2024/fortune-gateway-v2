// Gradual rollout of a new agent version. Stage changes and rollbacks are decided by the evaluate_rollout rules only.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { btnGhost, btnPrimary, inputCls } from "@/lib/registry";
import type { SignalTone } from "@/lib/gateway-data";

type Check = { share?: number; canary_runs?: number; baseline_runs?: number; canary_failures?: number; extra_failures?: number; cost_change_pct?: number | null; latency_change_pct?: number | null; min_runs?: number; event?: string; reason?: string; checked_at?: string };
type Ro = { id: string; version_id: string; baseline_version_id: string | null; stages: number[]; stage_index: number; status: string; reason: string | null; last_check: Check; history: Check[]; created_at: string; finished_at: string | null };
type V = { id: string; version_number: number };
const tone = (s: string): SignalTone => (s === "PROMOTED" ? "verified" : s === "ROLLED_BACK" ? "blocked" : s === "CANCELLED" ? "attention" : "runtime");
const pct = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n > 0 ? "+" : ""}${n}%`);

export function RolloutPanel({ agentId, activeId, canManage }: { agentId: string; activeId: string | null; canManage: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["rollouts", agentId],
    refetchInterval: 10000,
    queryFn: async () => {
      const [r, v] = await Promise.all([
        supabase.from("version_rollouts").select("*").eq("agent_id", agentId).order("created_at", { ascending: false }).limit(10),
        supabase.from("agent_versions").select("id, version_number").eq("agent_id", agentId).order("version_number", { ascending: false }),
      ]);
      if (r.error) throw r.error;
      return { rolls: (r.data ?? []) as unknown as Ro[], vers: (v.data ?? []) as V[] };
    },
  });
  const rolls = q.data?.rolls ?? [];
  const vers = q.data?.vers ?? [];
  const vn = (id: string | null) => { const v = vers.find((x) => x.id === id); return v ? `v${v.version_number}` : "—"; };
  const active = rolls.find((r) => r.status === "ACTIVE");
  const [pick, setPick] = useState("");
  const [stages, setStages] = useState("5, 25, 50");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["rollouts", agentId] }); qc.invalidateQueries({ queryKey: ["agent", agentId] }); qc.invalidateQueries({ queryKey: ["agent-versions", agentId] }); };

  async function start() {
    const s = stages.split(",").map((x) => parseInt(x.trim(), 10)).filter((n) => !Number.isNaN(n));
    const { error } = await supabase.rpc("start_rollout", { _version: pick, _stages: s });
    setMsg(error ? { ok: false, t: error.message } : { ok: true, t: "Rollout started." });
    if (!error) { setPick(""); refresh(); }
  }
  async function stop(id: string) {
    if (!confirm("Stop this rollout? All requests go back to the live version.")) return;
    const { error } = await supabase.rpc("cancel_rollout", { _id: id });
    setMsg(error ? { ok: false, t: error.message } : { ok: true, t: "Rollout stopped." });
    refresh();
  }

  return (
    <Panel title="Gradual rollout" className="mt-4">
      <p className="mb-3 text-xs text-muted-foreground">
        A new version first gets a small share of requests, chosen the same way every time from the request id. After enough runs at each step it moves up automatically, and after the last step it becomes live for everyone. If it fails more, costs more, gets slower than this agent's approval rules allow, or gets mostly bad ratings, it is rolled back straight away.
      </p>
      {msg && <p className={`mb-2 text-sm ${msg.ok ? "text-verified" : "text-blocked"}`}>{msg.t}</p>}
      {active ? (
        <div className="mb-4 rounded-sm border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-mono text-sm">{vn(active.version_id)} vs live {vn(active.baseline_version_id)} <StatusCapsule tone="runtime">{active.stages[active.stage_index]}% OF REQUESTS</StatusCapsule></div>
            {canManage && <button className={btnGhost} onClick={() => stop(active.id)}>Stop rollout</button>}
          </div>
          <div className="mt-3 flex gap-1">
            {active.stages.map((s, i) => (
              <div key={i} className={`flex-1 rounded-sm px-2 py-1 text-center font-mono text-[11px] ${i < active.stage_index ? "bg-verified/20 text-verified" : i === active.stage_index ? "bg-runtime/20 text-runtime" : "bg-muted text-muted-foreground"}`}>{s}%</div>
            ))}
            <div className="flex-1 rounded-sm bg-muted px-2 py-1 text-center font-mono text-[11px] text-muted-foreground">100% live</div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            This step: {active.last_check.canary_runs ?? 0} of {active.last_check.min_runs ?? 3} runs needed on the new version · {active.last_check.baseline_runs ?? 0} on the live version · extra failures {active.last_check.extra_failures ?? 0} · cost {pct(active.last_check.cost_change_pct)} · speed {pct(active.last_check.latency_change_pct)}
          </p>
        </div>
      ) : canManage && (
        <div className="mb-4 flex flex-wrap items-end gap-2">
          <label className="block"><span className="mono-label">version to roll out</span>
            <select className={inputCls} value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">choose…</option>
              {vers.filter((v) => v.id !== activeId).map((v) => <option key={v.id} value={v.id}>v{v.version_number}</option>)}
            </select></label>
          <label className="block"><span className="mono-label">steps (% of requests)</span>
            <input className={inputCls} value={stages} onChange={(e) => setStages(e.target.value)} /></label>
          <button className={btnPrimary} disabled={!pick || !activeId} onClick={start}>Start rollout</button>
          {!activeId && <span className="text-xs text-muted-foreground">Make a version live first.</span>}
        </div>
      )}
      {rolls.filter((r) => r.status !== "ACTIVE").length > 0 && (
        <ul className="divide-y divide-border/60">
          {rolls.filter((r) => r.status !== "ACTIVE").map((r) => (
            <li key={r.id} className="py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2 font-mono">{vn(r.version_id)} <StatusCapsule tone={tone(r.status)}>{r.status.replace("_", " ")}</StatusCapsule>
                <span className="text-[11px] text-muted-foreground">{new Date(r.finished_at ?? r.created_at).toLocaleString()}</span></div>
              {r.reason && <p className="text-xs text-muted-foreground">{r.reason}</p>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
