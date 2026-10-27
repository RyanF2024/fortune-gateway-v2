import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fieldCls } from "@/lib/ui-classes";
import { saveEliCriteria } from "@/lib/eli/eli.functions";
import type { OutcomeCriteria } from "@/lib/eli/criteria";

export function EliCriteria({ orgId, agents, criteria, canAdmin, onSaved }: { orgId: string; agents: { id: string; name: string }[]; criteria: { agentId: string; version: number; criteria: OutcomeCriteria }[]; canAdmin: boolean; onSaved: () => void }) {
  const [agentId, setAgentId] = useState(agents[0]?.id ?? "");
  const selected = criteria.find(c => c.agentId === agentId);
  const [draft, setDraft] = useState<OutcomeCriteria | null>(null);
  const [busy, setBusy] = useState(false);
  const save = useServerFn(saveEliCriteria);
  const value = draft ?? selected?.criteria ?? { objective: "", definition_key: "", definition_version: 1, required_dimensions: ["task_fulfilment"], min_runs: 3, min_token_reduction_pct: 10, max_latency_increase_pct: 0 };
  const update = (p: Partial<OutcomeCriteria>) => setDraft({ ...value, ...p });
  const submit = async () => { setBusy(true); try { const result = await save({ data: { org: orgId, agentId, criteria: value } }); toast.success(`Outcome criteria v${result.version} saved`); setDraft(null); onSaved(); } catch (e) { toast.error(e instanceof Error ? e.message : "Criteria not saved"); } finally { setBusy(false); } };
  return <section className="mt-6 border-t border-border pt-5">
    <h3 className="mono-label">Outcome criteria</h3>
    {!agents.length ? <p className="mt-2 text-sm text-muted-foreground">No agents available. Criteria and agent-version recommendations require an agent.</p> : <>
      <label className="mt-3 block"><span className="mono-label">Agent</span><select className={`${fieldCls} mt-1`} value={agentId} onChange={e => { setAgentId(e.target.value); setDraft(null); }}>{agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      <p className="mt-2 text-xs text-muted-foreground">{selected ? `Criteria v${selected.version}` : "No saved criteria"} · candidate validation and approval remain separate</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="sm:col-span-2"><span className="mono-label">Required outcome</span><input className={`${fieldCls} mt-1`} disabled={!canAdmin} value={value.objective} onChange={e => update({ objective: e.target.value })} /></label>
        <label><span className="mono-label">Evaluation definition</span><input className={`${fieldCls} mt-1`} disabled={!canAdmin} value={value.definition_key} onChange={e => update({ definition_key: e.target.value })} /></label>
        <label><span className="mono-label">Evaluation version</span><input type="number" min={1} className={`${fieldCls} mt-1`} disabled={!canAdmin} value={value.definition_version} onChange={e => update({ definition_version: Number(e.target.value) })} /></label>
        <label className="sm:col-span-2"><span className="mono-label">Required dimensions (comma-separated)</span><input className={`${fieldCls} mt-1`} disabled={!canAdmin} value={value.required_dimensions.join(", ")} onChange={e => update({ required_dimensions: e.target.value.split(",").map(d => d.trim()) })} /></label>
        <label><span className="mono-label">Minimum evaluated runs</span><input type="number" min={1} max={100} className={`${fieldCls} mt-1`} disabled={!canAdmin} value={value.min_runs} onChange={e => update({ min_runs: Number(e.target.value) })} /></label>
        <label><span className="mono-label">Token reduction target (%)</span><input type="number" min={1} max={90} className={`${fieldCls} mt-1`} disabled={!canAdmin} value={value.min_token_reduction_pct} onChange={e => update({ min_token_reduction_pct: Number(e.target.value) })} /></label>
        <label><span className="mono-label">Maximum latency increase (%)</span><input type="number" min={0} max={100} className={`${fieldCls} mt-1`} disabled={!canAdmin} value={value.max_latency_increase_pct} onChange={e => update({ max_latency_increase_pct: Number(e.target.value) })} /></label>
      </div>
      {canAdmin ? <Button className="mt-4" size="sm" disabled={busy || !value.objective.trim() || !value.definition_key.trim()} onClick={() => void submit()}><Save />{busy ? "Saving…" : "Save new criteria version"}</Button> : null}
    </>}
  </section>;
}