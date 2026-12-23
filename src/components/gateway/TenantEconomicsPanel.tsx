import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { btnGhost, btnPrimary, inputCls } from "@/lib/registry";
import { fmtUsd } from "@/lib/runtime-queries";

type Row = {
  tenant_binding_id: string; application_id: string; application_name: string; tenant_ref: string; display_name: string | null; binding_status: string;
  runs: number; completed: number; failed: number; total_tokens: number; cost_usd: number;
  month_usd: number; month_tokens: number; held_usd: number; held_tokens: number; open_holds: number;
  monthly_limit_usd: number | null; monthly_token_limit: number | null; budget_id: string | null;
};

/** Share of a hard limit already spent plus held; a run is refused when its worst case no longer fits. */
function used(spent: number, held: number, limit: number | null) {
  return limit === null ? null : (Number(spent) + Number(held)) / Number(limit);
}

/** Per-tenant usage from recorded runs, with each tenant's hard monthly budget. Shown only when the workspace has tenants. */
export function TenantEconomicsPanel({ orgId, canEdit, className }: { orgId: string; canEdit: boolean; className?: string }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [usd, setUsd] = useState("");
  const [tokens, setTokens] = useState("");
  const q = useQuery({
    queryKey: ["tenant-usage", orgId], refetchInterval: 30000, enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("tenant_usage_summary", { _org: orgId });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const rows = q.data ?? [];
  if (q.isError) return <Panel title="Tenants · this month" className={className ?? ""}><p className="text-sm text-destructive">Tenant usage could not load. <button className="underline" onClick={() => q.refetch()}>Try again</button></p></Panel>;
  if (!rows.length) return null;

  const open = (r: Row) => { setEditing(r.tenant_binding_id); setUsd(r.monthly_limit_usd === null ? "" : String(r.monthly_limit_usd)); setTokens(r.monthly_token_limit === null ? "" : String(r.monthly_token_limit)); };
  const save = async (r: Row) => {
    const u = usd.trim() === "" ? null : Number(usd), t = tokens.trim() === "" ? null : Number(tokens);
    if ((u !== null && !(u > 0)) || (t !== null && !(Number.isInteger(t) && t > 0))) { toast.error("Enter an amount above 0, and a whole number of tokens"); return; }
    if (u === null && t === null) { toast.error("Set a dollar limit, a token limit, or both"); return; }
    const { error } = r.budget_id
      ? await supabase.from("tenant_budgets").update({ monthly_limit_usd: u, monthly_token_limit: t }).eq("id", r.budget_id)
      : await supabase.from("tenant_budgets").insert({ organization_id: orgId, application_id: r.application_id, tenant_binding_id: r.tenant_binding_id, monthly_limit_usd: u, monthly_token_limit: t });
    if (error) { toast.error(error.message); return; }
    setEditing(null); toast.success("Tenant budget saved");
    qc.invalidateQueries({ queryKey: ["tenant-usage", orgId] });
  };
  const remove = async (r: Row) => {
    if (!r.budget_id) return;
    const { error } = await supabase.from("tenant_budgets").delete().eq("id", r.budget_id);
    if (error) { toast.error(error.message); return; }
    setEditing(null); toast.success("Tenant budget removed");
    qc.invalidateQueries({ queryKey: ["tenant-usage", orgId] });
  };

  return (
    <Panel title="Tenants · this month" className={className ?? ""}>
      <p className="mb-3 text-xs text-muted-foreground">Usage comes from recorded runs. A tenant budget is a hard limit: each run sets aside its worst-case cost first and is refused if that no longer fits.</p>
      <ul className="space-y-4">
        {rows.map((r) => {
          const pUsd = used(r.month_usd, r.held_usd, r.monthly_limit_usd), pTok = used(r.month_tokens, r.held_tokens, r.monthly_token_limit);
          const pct = Math.max(pUsd ?? 0, pTok ?? 0);
          const has = r.budget_id !== null;
          const tone = !has ? "attention" : pct >= 1 ? "blocked" : pct >= 0.7 ? "attention" : "verified";
          return (
            <li key={r.tenant_binding_id}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2 font-mono text-xs">
                <span className="min-w-0 truncate">{r.display_name ?? r.tenant_ref} <span className="text-muted-foreground">· {r.application_name} · {r.tenant_ref}{r.binding_status !== "ACTIVE" ? ` · ${r.binding_status.toLowerCase()}` : ""}</span></span>
                <StatusCapsule tone={tone}>{!has ? "NO LIMIT" : pct >= 1 ? "LIMIT REACHED" : pct >= 0.7 ? "NEAR LIMIT" : "WITHIN LIMIT"}</StatusCapsule>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted-foreground">
                <span>{Number(r.runs)} runs ({Number(r.completed)} completed, {Number(r.failed)} failed)</span>
                <span>{fmtUsd(Number(r.month_usd))}{r.monthly_limit_usd !== null ? ` / ${fmtUsd(Number(r.monthly_limit_usd))}` : ""} spent</span>
                <span>{Number(r.month_tokens).toLocaleString()}{r.monthly_token_limit !== null ? ` / ${Number(r.monthly_token_limit).toLocaleString()}` : ""} tokens</span>
                {Number(r.open_holds) > 0 && <span>{fmtUsd(Number(r.held_usd))} · {Number(r.held_tokens).toLocaleString()} tokens held by {Number(r.open_holds)} running</span>}
              </div>
              {has && (
                <div className="mt-1 h-1.5 bg-border" role="img" aria-label={`${Math.round(pct * 100)}% of the tenant budget is spent or held`}>
                  <div className={`h-1.5 ${pct >= 1 ? "bg-destructive" : "bg-primary"}`} style={{ width: `${Math.min(100, pct * 100)}%` }} />
                </div>
              )}
              {canEdit && (editing === r.tenant_binding_id ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <input className={inputCls + " w-32"} type="number" min="0" step="0.01" placeholder="$ / month" value={usd} onChange={(e) => setUsd(e.target.value)} aria-label="Monthly limit in USD" />
                  <input className={inputCls + " w-40"} type="number" min="0" step="1" placeholder="tokens / month" value={tokens} onChange={(e) => setTokens(e.target.value)} aria-label="Monthly token limit" />
                  <button className={btnPrimary} onClick={() => save(r)}>Save limit</button>
                  {has && <button className={btnGhost} onClick={() => remove(r)}>Remove limit</button>}
                  <button className={btnGhost} onClick={() => setEditing(null)}>Cancel</button>
                </div>
              ) : (
                <button className={btnGhost + " mt-2"} onClick={() => open(r)}>{has ? "Change limit" : "Set limit"}</button>
              ))}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
