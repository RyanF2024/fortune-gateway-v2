import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { btnGhost, btnPrimary, inputCls } from "@/lib/registry";
import { fmtUsd } from "@/lib/runtime-queries";

type Scope = "ORGANIZATION" | "APPLICATION" | "AGENT";

/** Monthly budgets with deterministic projection. Thresholds 70/85/100% raise alerts; nothing is ever shut down. */
export function budgetStatus(spent: number, limit: number) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const elapsed = Math.max(0.02, (now.getTime() - start) / (end - start));
  const projected = spent / elapsed;
  const pct = spent / limit;
  const state = pct >= 1 ? "OVER BUDGET" : pct >= 0.85 ? "AT RISK" : pct >= 0.7 || projected > limit ? "WATCH" : "ON TRACK";
  const tone = pct >= 1 ? "blocked" : pct >= 0.7 || projected > limit ? "attention" : "verified";
  return { pct, projected, state, tone: tone as "blocked" | "attention" | "verified" };
}

export function BudgetsPanel({ orgId, canEdit, className }: { orgId: string; canEdit: boolean; className?: string }) {
  const qc = useQueryClient();
  const [scope, setScope] = useState<Scope>("ORGANIZATION");
  const [target, setTarget] = useState("");
  const [limit, setLimit] = useState("");
  const q = useQuery({
    queryKey: ["budgets", orgId], refetchInterval: 30000, enabled: !!orgId,
    queryFn: async () => {
      const from = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
      const [b, a, g, t] = await Promise.all([
        supabase.from("budgets").select("id, scope, application_id, agent_id, monthly_limit_usd, applications(name), agents(name)").eq("organization_id", orgId),
        supabase.from("applications").select("id, name").eq("organization_id", orgId),
        supabase.from("agents").select("id, name").eq("organization_id", orgId),
        supabase.from("ai_tasks").select("cost_amount, application_id, agent_id").eq("organization_id", orgId).gte("created_at", from).limit(10000),
      ]);
      if (b.error) throw b.error;
      return { budgets: b.data ?? [], apps: a.data ?? [], agents: g.data ?? [], month: t.data ?? [] };
    },
  });
  const month = q.data?.month ?? [];

  const add = async () => {
    const v = Number(limit);
    if (!(v > 0)) { toast.error("Enter a monthly amount above $0"); return; }
    if (scope !== "ORGANIZATION" && !target) { toast.error("Choose what the budget is for"); return; }
    const { error } = await supabase.from("budgets").insert({
      organization_id: orgId, scope, monthly_limit_usd: v,
      application_id: scope === "APPLICATION" ? target : null, agent_id: scope === "AGENT" ? target : null,
    });
    if (error) { toast.error(error.message.includes("budgets_target_uniq") ? "That already has a budget" : error.message); return; }
    setLimit(""); setTarget(""); toast.success("Budget saved");
    qc.invalidateQueries({ queryKey: ["budgets", orgId] });
  };
  const remove = async (id: string) => {
    const { error } = await supabase.from("budgets").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["budgets", orgId] });
  };

  const options = scope === "APPLICATION" ? q.data?.apps ?? [] : q.data?.agents ?? [];
  return (
    <Panel title="Budgets · this month" className={className ?? ""}>
      {(q.data?.budgets ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No budgets yet. Alerts are raised at 70%, 85% and 100%; requests are never stopped.</p> : (
        <ul className="space-y-3">
          {q.data!.budgets.map((b: any) => {
            const spent = month.filter((t) => b.scope === "ORGANIZATION" || (b.scope === "APPLICATION" && t.application_id === b.application_id) || (b.scope === "AGENT" && t.agent_id === b.agent_id))
              .reduce((a, t) => a + Number(t.cost_amount || 0), 0);
            const lim = Number(b.monthly_limit_usd);
            const s = budgetStatus(spent, lim);
            const name = b.scope === "ORGANIZATION" ? "Organisation" : b.applications?.name ?? b.agents?.name ?? "—";
            return (
              <li key={b.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono text-xs">
                  <span>{name} <span className="text-muted-foreground">· {b.scope.toLowerCase()}</span></span>
                  <span className="flex items-center gap-2">
                    {fmtUsd(spent)} / {fmtUsd(lim)} · projected {fmtUsd(s.projected)}
                    <StatusCapsule tone={s.tone}>{s.state}</StatusCapsule>
                    {canEdit && <button className="text-muted-foreground hover:text-foreground" onClick={() => remove(b.id)} aria-label="Remove budget">×</button>}
                  </span>
                </div>
                <div className="relative mt-1 h-1.5 bg-border">
                  <div className={`h-1.5 ${s.tone === "blocked" ? "bg-destructive" : "bg-primary"}`} style={{ width: `${Math.min(100, s.pct * 100)}%` }} />
                  {[70, 85].map((m) => <span key={m} className="absolute top-0 h-1.5 w-px bg-foreground/50" style={{ left: `${m}%` }} />)}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {canEdit && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
          <select className={inputCls} value={scope} onChange={(e) => { setScope(e.target.value as Scope); setTarget(""); }} aria-label="Budget for">
            <option value="ORGANIZATION">Organisation</option><option value="APPLICATION">Application</option><option value="AGENT">Agent</option>
          </select>
          {scope !== "ORGANIZATION" && (
            <select className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Target">
              <option value="">Choose…</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          )}
          <input className={inputCls + " w-32"} type="number" min="0" step="0.01" placeholder="$ / month" value={limit} onChange={(e) => setLimit(e.target.value)} aria-label="Monthly budget in USD" />
          <button className={btnPrimary} onClick={add}>Add budget</button>
          <span className={btnGhost + " pointer-events-none opacity-60"}>soft limit · alerts only</span>
        </div>
      )}
    </Panel>
  );
}
