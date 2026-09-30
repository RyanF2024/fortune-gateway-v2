import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast } from "@/lib/org-queries";
import { ROLE_OPTIONS } from "@/lib/playbooks/types";

type Pb = { id: string; organization_id: string; run_min_role: string; edit_min_role: string; publish_min_role: string };
const sel = "rounded-sm border border-border bg-obsidian px-2 py-1 font-mono text-xs";
const label = (r: string) => r.replace("ORG_", "").toLowerCase();

/** Which agents this playbook applies to, and which team roles can run / edit / publish it. */
export function PlaybookSettings({ playbook, role, onChanged }: { playbook: Pb; role: string | null | undefined; onChanged: () => void }) {
  const qc = useQueryClient();
  const canEdit = atLeast(role as never, playbook.edit_min_role as never);
  const isAdmin = atLeast(role as never, "ADMIN");
  const [pick, setPick] = useState("");
  const q = useQuery({
    queryKey: ["playbook-agents", playbook.id],
    queryFn: async () => {
      const [all, links] = await Promise.all([
        supabase.from("agents").select("id, name").eq("organization_id", playbook.organization_id).order("name"),
        supabase.from("playbook_agents").select("id, agent_id").eq("playbook_id", playbook.id),
      ]);
      return { agents: all.data ?? [], links: links.data ?? [] };
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["playbook-agents", playbook.id] }); qc.invalidateQueries({ queryKey: ["playbook-agent-map"] }); onChanged(); };
  const link = async () => {
    if (!pick) return;
    const { error } = await supabase.from("playbook_agents").insert({ organization_id: playbook.organization_id, playbook_id: playbook.id, agent_id: pick });
    if (error) return void toast.error(error.message);
    setPick(""); refresh();
  };
  const unlink = async (id: string) => {
    const { error } = await supabase.from("playbook_agents").delete().eq("id", id);
    if (error) return void toast.error(error.message);
    refresh();
  };
  const setRole = async (k: "run_min_role" | "edit_min_role" | "publish_min_role", v: string) => {
    const { error } = await supabase.from("playbooks").update({ [k]: v } as never).eq("id", playbook.id);
    if (error) return void toast.error(error.message);
    toast.success("Access updated"); onChanged();
  };

  const linked = (q.data?.links ?? []).map((l) => ({ ...l, name: q.data?.agents.find((a) => a.id === l.agent_id)?.name ?? "—" }));
  const free = (q.data?.agents ?? []).filter((a) => !linked.some((l) => l.agent_id === a.id));

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Applies to agents">
        {linked.length === 0 ? <p className="text-sm text-muted-foreground">Not linked to any agent yet. Runs can still be made without one.</p> : (
          <ul className="space-y-2">
            {linked.map((l) => (
              <li key={l.id} className="flex items-center justify-between border-b border-border pb-2 text-sm">
                {l.name}
                {canEdit ? <button className="mono-label text-blocked hover:underline" onClick={() => unlink(l.id)}>remove</button> : null}
              </li>
            ))}
          </ul>
        )}
        {canEdit && free.length ? (
          <div className="mt-4 flex gap-2">
            <select className={sel} value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Choose an agent…</option>
              {free.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <button className="mono-label hover:text-foreground" onClick={link}>+ link</button>
          </div>
        ) : null}
      </Panel>
      <Panel title="Who can do what">
        <div className="space-y-3 text-sm">
          {([["run_min_role", "Run"], ["edit_min_role", "Edit drafts & agents"], ["publish_min_role", "Publish & roll back"]] as const).map(([k, l]) => (
            <div key={k} className="flex items-center justify-between">
              <span>{l}</span>
              {isAdmin ? (
                <select className={sel} value={playbook[k]} onChange={(e) => setRole(k, e.target.value)}>
                  {ROLE_OPTIONS.filter((r) => k === "run_min_role" ? r !== "VIEWER" : r !== "VIEWER" && r !== "OPERATOR").map((r) => <option key={r} value={r}>{label(r)} and above</option>)}
                </select>
              ) : <span className="font-mono text-xs text-muted-foreground">{label(playbook[k])} and above</span>}
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Only admins can change these. Publishing always needs at least developer rights; the database enforces both.</p>
        </div>
      </Panel>
    </div>
  );
}
