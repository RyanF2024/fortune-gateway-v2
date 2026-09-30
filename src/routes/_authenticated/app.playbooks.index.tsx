import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { NoOrg } from "@/components/gateway/OrgPicker";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg } from "@/lib/registry";
import { atLeast } from "@/lib/org-queries";
import { emptyConfig, newStepId, slugify } from "@/lib/playbooks/types";
import { fmtUsd } from "@/lib/runtime-queries";
import { usePlaybookList } from "@/lib/playbooks/queries";

export const Route = createFileRoute("/_authenticated/app/playbooks/")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Playbooks — FORTUNE//GATEWAY" },
      { name: "description", content: "Reusable, versioned execution strategies that Gateway can run, measure and improve." },
      { property: "og:title", content: "Playbooks — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Reusable, versioned execution strategies that Gateway can run, measure and improve." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PlaybooksIndex,
});

const inputCls = "w-full rounded-sm border border-border bg-obsidian px-3 py-2 text-sm";

function PlaybooksIndex() {
  const { orgId, role, loading } = useCurrentOrg();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = usePlaybookList(orgId);
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const canDev = atLeast(role, "DEVELOPER");

  if (!loading && !orgId) return <AppShell title="Playbooks" live><NoOrg loading={loading} /></AppShell>;

  const create = async () => {
    if (name.trim().length < 2) return void toast.error("Give the playbook a name.");
    const { data: u } = await supabase.auth.getUser();
    const { data: pb, error } = await supabase.from("playbooks").insert({ organization_id: orgId!, name: name.trim(), slug: `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`, purpose, created_by: u.user!.id }).select("id").single();
    if (error) return void toast.error(error.message);
    const cfg = emptyConfig();
    cfg.inputs = [{ name: "input", label: "Input", type: "long_text", required: true }];
    cfg.steps = [{ id: newStepId(), name: "Do the work", type: "generate", instruction: `${purpose || "Complete the task"} using: {{input}}`, model: "auto", enabled: true }];
    await supabase.from("playbook_versions").insert({ organization_id: orgId!, playbook_id: pb.id, version_number: 1, purpose, configuration: cfg, created_by: u.user!.id });
    qc.invalidateQueries({ queryKey: ["playbooks", orgId] });
    nav({ to: "/app/playbooks/$id", params: { id: pb.id }, search: { tab: "edit" } });
  };

  const list = (q.data ?? []).filter((p) => (showArchived ? p.status === "ARCHIVED" : p.status !== "ARCHIVED") && (p.name + p.purpose).toLowerCase().includes(search.toLowerCase()));

  return (
    <AppShell title="Playbooks" subtitle="Reusable ways of getting work done. Run them, measure them, make them better." live>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <input className={`${inputCls} max-w-xs`} placeholder="Search playbooks" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="mono-label hover:text-foreground" onClick={() => setShowArchived((s) => !s)}>{showArchived ? "show active" : "show archived"}</button>
        <Link to="/app/playbooks/templates" className="mono-label hover:text-foreground">templates</Link>
        <Link to="/app/playbooks/agents" className="mono-label hover:text-foreground">by agent</Link>
        {canDev ? <button className="ml-auto rounded-sm bg-runtime px-4 py-2 font-mono text-[11px] tracking-[0.14em] text-primary-foreground uppercase" onClick={() => setCreating(true)}>New playbook</button> : null}
      </div>

      {creating ? (
        <Panel title="New playbook" className="mb-6">
          <div className="space-y-3">
            <input className={inputCls} placeholder="Name, e.g. Competitor research" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <textarea className={inputCls} rows={2} placeholder="What should this playbook accomplish?" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
            <div className="flex gap-3">
              <button className="rounded-sm bg-runtime px-4 py-2 font-mono text-[11px] uppercase text-primary-foreground" onClick={create}>Create and edit</button>
              <button className="mono-label" onClick={() => setCreating(false)}>cancel</button>
            </div>
            <p className="text-xs text-muted-foreground">Tip: you can also plan work on Home and choose “Save as playbook” after it runs.</p>
          </div>
        </Panel>
      ) : null}

      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : list.length === 0 ? (
        <Panel title={showArchived ? "No archived playbooks" : "No playbooks yet"}>
          <p className="text-sm text-muted-foreground">A playbook captures how a type of work gets done — its inputs, steps, output and how results are judged — so you can run it again and improve it over time.</p>
        </Panel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => (
            <Link key={p.id} to="/app/playbooks/$id" params={{ id: p.id }} className="panel block p-5 transition-colors hover:border-runtime/60">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-lg font-medium">{p.name}</h3>
                <StatusCapsule tone={p.status === "PUBLISHED" ? "verified" : p.status === "ARCHIVED" ? "blocked" : "attention"}>{p.status.toLowerCase()}</StatusCapsule>
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{p.purpose || "No purpose written yet."}</p>
              <div className="mt-4 grid grid-cols-3 gap-2 font-mono text-xs">
                <div><div className="mono-label">version</div>{p.currentVersion ? `v${p.currentVersion}` : "—"}{p.hasDraft ? " +draft" : ""}</div>
                <div><div className="mono-label">runs</div>{p.runs}</div>
                <div><div className="mono-label">avg cost</div>{p.avgCost === null ? "—" : fmtUsd(p.avgCost)}</div>
              </div>
              {p.passRate !== null ? <div className="mt-2 font-mono text-xs text-muted-foreground">{Math.round(p.passRate * 100)}% of runs passed their checks</div> : null}
            </Link>
          ))}
        </div>
      )}
    </AppShell>
  );
}
