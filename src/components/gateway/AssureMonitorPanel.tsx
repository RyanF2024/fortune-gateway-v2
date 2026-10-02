import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { checkAssureMonitorNow, setAssureMonitor } from "@/lib/assure-monitor.functions";
import { monoFieldCls } from "@/lib/ui-classes";

type Mon = { agent_id: string; enabled: boolean; interval_hours: number; cost_cap_usd: number; last_check_at: string | null; next_check_at: string };
type Chk = { agent_id: string; status: string; passed: number; total: number; drift_count: number; drifted: { name: string; detail?: string }[]; created_at: string; cost_usd: number };
const tone = (s?: string) => (s === "OK" ? "verified" : s === "DRIFT" ? "blocked" : s === "FAILING" ? "attention" : "runtime") as "verified" | "blocked" | "attention" | "runtime";
const label = (s?: string) => (!s ? "never checked" : s === "OK" ? "stable" : s === "DRIFT" ? "drift detected" : s === "FAILING" ? "failing tests" : s.toLowerCase());

/** Live-version drift monitoring per agent. Shared by the Assurance control room and the Accept page. */
export function AssureMonitorPanel({ orgId, isAdmin, title = "Drift monitoring" }: { orgId: string; isAdmin: boolean; title?: string }) {
  const qc = useQueryClient();
  const setFn = useServerFn(setAssureMonitor);
  const checkFn = useServerFn(checkAssureMonitorNow);
  const [busy, setBusy] = useState<string | null>(null);
  const [edit, setEdit] = useState<(Mon & { name: string }) | null>(null);
  const q = useQuery({
    queryKey: ["assure-monitor", orgId], refetchInterval: 15000,
    queryFn: async () => {
      const [a, m, c] = await Promise.all([
        supabase.from("agents").select("id, name, active_version_id").eq("organization_id", orgId).order("name"),
        supabase.from("assure_monitors").select("agent_id, enabled, interval_hours, cost_cap_usd, last_check_at, next_check_at").eq("organization_id", orgId),
        supabase.from("assure_monitor_checks").select("agent_id, status, passed, total, drift_count, drifted, created_at, cost_usd").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(300),
      ]);
      return { agents: a.data ?? [], mons: (m.data ?? []) as Mon[], checks: (c.data ?? []) as unknown as Chk[] };
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["assure-monitor", orgId] }); qc.invalidateQueries({ queryKey: ["assure-control", orgId] }); };
  const save = async (v: Mon) => {
    try { await setFn({ data: { agentId: v.agent_id, enabled: v.enabled, intervalHours: v.interval_hours, costCapUsd: Number(v.cost_cap_usd) } }); toast.success("Monitoring saved"); setEdit(null); refresh(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const checkNow = async (id: string) => {
    setBusy(id);
    try { const r = await checkFn({ data: { agentId: id } }); toast[r.status === "DRIFT" ? "error" : "success"](`Check finished: ${label(r.status)}`); refresh(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const d = q.data;
  const drifting = d ? d.agents.filter((a) => d.checks.find((c) => c.agent_id === a.id)?.status === "DRIFT").length : 0;

  return (
    <Panel title={title} className="mt-6" bodyClassName="p-0 sm:p-0">
      <p className="px-4 pt-3 text-xs text-muted-foreground">Each live version is re-tested on a schedule with the agent's behaviour tests. A test that passed last time and fails now counts as drift and raises a critical alert.{drifting ? ` ${drifting} agent(s) drifting now.` : ""}</p>
      {!d ? <p className="p-4 text-sm text-muted-foreground">Loading…</p> : !d.agents.length ? <p className="p-4 text-sm text-muted-foreground">No agents yet.</p> : (
        <DataTable
          columns={["agent", "status", "last check", "schedule", "drifted tests", ""]}
          rows={d.agents.map((a) => {
            const m = d.mons.find((x) => x.agent_id === a.id);
            const c = d.checks.find((x) => x.agent_id === a.id);
            const cfg: Mon = m ?? { agent_id: a.id, enabled: true, interval_hours: 24, cost_cap_usd: 0.5, last_check_at: null, next_check_at: new Date().toISOString() };
            return [
              a.name,
              <StatusCapsule key="s" tone={tone(c?.status)}>{label(c?.status)}</StatusCapsule>,
              c ? `${new Date(c.created_at).toLocaleString()} · ${c.passed}/${c.total} passed · $${Number(c.cost_usd).toFixed(3)}` : "—",
              !a.active_version_id ? "no live version" : m?.enabled ? `every ${m.interval_hours}h · next ${new Date(m.next_check_at).toLocaleString()}` : m ? "paused" : "off",
              c?.drifted?.length ? c.drifted.map((x) => x.name).join(", ") : "none",
              isAdmin ? (
                <span key="b" className="flex gap-3">
                  <button className="mono-label hover:text-foreground" onClick={() => setEdit({ ...cfg, name: a.name })}>schedule</button>
                  <button className="mono-label text-runtime hover:underline disabled:opacity-50" disabled={busy === a.id || !a.active_version_id} onClick={() => checkNow(a.id)}>{busy === a.id ? "checking…" : "check now"}</button>
                </span>
              ) : "",
            ];
          })}
        />
      )}
      {edit ? (
        <div className="flex flex-wrap items-end gap-4 border-t border-border p-4">
          <span className="mono-label">{edit.name}</span>
          <label className="mono-label"><input type="checkbox" checked={edit.enabled} onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })} /> enabled</label>
          <label className="mono-label">every (hours)<br /><input type="number" min={1} max={168} className={monoFieldCls} value={edit.interval_hours} onChange={(e) => setEdit({ ...edit, interval_hours: Number(e.target.value) })} /></label>
          <label className="mono-label">cost cap per check ($)<br /><input type="number" min={0.05} max={5} step={0.05} className={monoFieldCls} value={edit.cost_cap_usd} onChange={(e) => setEdit({ ...edit, cost_cap_usd: Number(e.target.value) })} /></label>
          <button className="rounded-sm bg-runtime px-3 py-1.5 font-mono text-[11px] uppercase text-primary-foreground" onClick={() => save(edit)}>save</button>
          <button className="mono-label" onClick={() => setEdit(null)}>cancel</button>
        </div>
      ) : null}
    </Panel>
  );
}
