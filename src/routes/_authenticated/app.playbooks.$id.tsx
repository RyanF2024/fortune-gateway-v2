import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AppShell } from "@/components/gateway/AppShell";
import { DataTable, Metric, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { PlaybookEditor } from "@/components/playbooks/PlaybookEditor";
import { PlaybookSettings } from "@/components/playbooks/PlaybookSettings";
import { PlaybookRunner } from "@/components/playbooks/PlaybookRunner";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg } from "@/lib/registry";
import { atLeast } from "@/lib/org-queries";
import { normalizeConfig, slugify, type PbConfig, type PbStepResult } from "@/lib/playbooks/types";
import { fmtMs, fmtUsd } from "@/lib/runtime-queries";

const TABS = ["overview", "run", "edit", "versions", "runs"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/_authenticated/app/playbooks/$id")({
  staticData: { sitemap: false },
  validateSearch: (s) => z.object({ tab: z.enum(TABS).optional() }).parse(s),
  head: () => ({
    meta: [
      { title: "Playbook — FORTUNE//GATEWAY" },
      { name: "description", content: "Run, edit and version a reusable Gateway playbook, and see how each version performs." },
      { property: "og:title", content: "Playbook — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Run, edit and version a reusable Gateway playbook." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PlaybookDetail,
});

const when = (t: string | null) => (t ? new Date(t).toLocaleString() : "—");

function PlaybookDetail() {
  const { id } = Route.useParams();
  const { tab = "overview" } = Route.useSearch();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { orgId, role } = useCurrentOrg();
  const canDev = atLeast(role, "DEVELOPER");
  const [compare, setCompare] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["playbook", id],
    queryFn: async () => {
      const [p, v, r, la] = await Promise.all([
        supabase.from("playbooks").select("*").eq("id", id).maybeSingle(),
        supabase.from("playbook_versions").select("*").eq("playbook_id", id).order("version_number", { ascending: false }),
        supabase.from("playbook_runs").select("*").eq("playbook_id", id).order("created_at", { ascending: false }).limit(200),
        supabase.from("playbook_agents").select("agent_id, agents(id, name)").eq("playbook_id", id),
      ]);
      const linkedAgents = (la.data ?? []).map((x: any) => x.agents).filter(Boolean) as { id: string; name: string }[];
      return { pb: p.data, versions: v.data ?? [], runs: r.data ?? [], linkedAgents };
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["playbook", id] }); qc.invalidateQueries({ queryKey: ["playbooks"] }); };
  const setTab = (t: Tab) => nav({ to: "/app/playbooks/$id", params: { id }, search: { tab: t } });

  const d = q.data;
  if (q.isLoading) return <AppShell title="Playbook" live><p className="text-sm text-muted-foreground">Loading…</p></AppShell>;
  if (!d?.pb) return <AppShell title="Playbook" live><p className="text-sm text-muted-foreground">Playbook not found. <Link to="/app/playbooks" className="text-runtime">All playbooks →</Link></p></AppShell>;
  const pb = d.pb;
  const current = d.versions.find((v) => v.id === pb.current_version_id) ?? null;
  const draft = d.versions.find((v) => v.status === "DRAFT") ?? null;
  const done = d.runs.filter((r) => r.status === "COMPLETED");
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const evald = done.filter((r) => (r.evaluation_summary as any)?.total > 0);
  const passRate = evald.length ? evald.filter((r) => (r.evaluation_summary as any).passed).length / evald.length : null;
  const avgCost = avg(done.map((r) => Number(r.cost)));

  const newDraftFrom = async (v: { version_number: number; purpose: string; configuration: unknown; id: string }) => {
    if (draft) { setTab("edit"); return void toast.message("There's already a draft — finish or discard it first."); }
    const { data: u } = await supabase.auth.getUser();
    const next = Math.max(...d.versions.map((x) => x.version_number)) + 1;
    const { error } = await supabase.from("playbook_versions").insert({ organization_id: pb.organization_id, playbook_id: pb.id, version_number: next, purpose: v.purpose, configuration: v.configuration as never, parent_version_id: v.id, change_note: `Based on v${v.version_number}`, created_by: u.user!.id });
    if (error) return void toast.error(error.message);
    refresh(); setTab("edit");
  };
  const rollback = async (vid: string, n: number) => {
    if (!confirm(`Make v${n} the current version? Future runs will use it. Nothing is deleted.`)) return;
    const { error } = await supabase.rpc("rollback_playbook", { _version: vid });
    if (error) return void toast.error(error.message);
    toast.success(`v${n} is now current`); refresh();
  };
  const archive = async () => {
    const { error } = await supabase.from("playbooks").update({ status: pb.status === "ARCHIVED" ? "DRAFT" : "ARCHIVED" }).eq("id", pb.id);
    if (error) return void toast.error(error.message);
    refresh();
  };
  const duplicate = async () => {
    const src = current ?? draft ?? d.versions[0];
    const { data: u } = await supabase.auth.getUser();
    const name = `${pb.name} (copy)`.slice(0, 120);
    const { data: n, error } = await supabase.from("playbooks").insert({ organization_id: pb.organization_id, name, slug: `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`, purpose: pb.purpose, category: pb.category, created_by: u.user!.id }).select("id").single();
    if (error) return void toast.error(error.message);
    await supabase.from("playbook_versions").insert({ organization_id: pb.organization_id, playbook_id: n.id, version_number: 1, purpose: src?.purpose ?? pb.purpose, configuration: (src?.configuration ?? {}) as never, change_note: `Duplicated from ${pb.name}`, created_by: u.user!.id });
    qc.invalidateQueries({ queryKey: ["playbooks"] });
    nav({ to: "/app/playbooks/$id", params: { id: n.id }, search: { tab: "edit" } });
  };

  const perVersion = d.versions.filter((v) => v.status === "PUBLISHED").map((v) => {
    const rs = done.filter((r) => r.playbook_version_id === v.id);
    const ev = rs.filter((r) => (r.evaluation_summary as any)?.total > 0);
    return { v, runs: rs.length, cost: avg(rs.map((r) => Number(r.cost))), time: avg(rs.map((r) => r.latency_ms)), pass: ev.length ? ev.filter((r) => (r.evaluation_summary as any).passed).length / ev.length : null };
  });

  return (
    <AppShell title={pb.name} subtitle={pb.purpose || "Reusable playbook"} live>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Link to="/app/playbooks" className="mono-label hover:text-foreground">← playbooks</Link>
        <StatusCapsule tone={pb.status === "PUBLISHED" ? "verified" : pb.status === "ARCHIVED" ? "blocked" : "attention"}>{pb.status.toLowerCase()}</StatusCapsule>
        {current ? <span className="mono-label">current v{current.version_number}</span> : null}
        {canDev ? (
          <span className="ml-auto flex gap-4">
            <button className="mono-label hover:text-foreground" onClick={duplicate}>duplicate</button>
            <button className="mono-label hover:text-foreground" onClick={archive}>{pb.status === "ARCHIVED" ? "restore" : "archive"}</button>
          </span>
        ) : null}
      </div>
      <div className="mb-6 flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-2 font-mono text-[11px] tracking-[0.14em] uppercase ${tab === t ? "border-b-2 border-runtime text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
            {t === "edit" ? (draft ? "edit draft" : "edit") : t}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="runs" value={String(d.runs.length)} note={`${d.runs.filter((r) => r.status === "FAILED").length} failed`} />
            <Metric label="passed checks" value={passRate === null ? "—" : `${Math.round(passRate * 100)}%`} tone="verified" />
            <Metric label="average cost" value={avgCost === null ? "—" : fmtUsd(avgCost)} tone="improve" />
            <Metric label="average time" value={fmtMs(avg(done.map((r) => r.latency_ms)))} tone="inference" />
          </div>
          <Panel title="How it works">
            {current ? <Summary cfg={normalizeConfig(current.configuration)} /> : <p className="text-sm text-muted-foreground">Nothing published yet. Finish the draft and publish it to run this playbook.</p>}
            <div className="mt-4 flex gap-3">
              {current ? <button className="rounded-sm bg-runtime px-4 py-2 font-mono text-[11px] uppercase text-primary-foreground" onClick={() => setTab("run")}>Run playbook</button> : null}
              <button className="rounded-sm border border-border px-4 py-2 font-mono text-[11px] uppercase hover:bg-graphite" onClick={() => (draft ? setTab("edit") : current && newDraftFrom(current))}>{draft ? "Continue draft" : "Create new version"}</button>
            </div>
          </Panel>
          <PlaybookSettings playbook={pb} role={role} onChanged={refresh} />
        </div>
      ) : null}

      {tab === "run" ? (current ? <PlaybookRunner playbookId={pb.id} version={current} canRun={atLeast(role, (pb.run_min_role === "VIEWER" ? "OPERATOR" : pb.run_min_role) as never) && pb.status !== "ARCHIVED"} avgCost={avgCost} agents={d.linkedAgents} /> : <p className="text-sm text-muted-foreground">Publish a version first.</p>) : null}

      {tab === "edit" ? (
        draft ? <PlaybookEditor orgId={orgId!} draft={draft} canEdit={atLeast(role, pb.edit_min_role as never)} onSaved={refresh} />
          : <Panel title="No draft"><p className="text-sm text-muted-foreground">Published versions can't be changed.</p>{canDev && current ? <button className="mt-3 rounded-sm bg-runtime px-4 py-2 font-mono text-[11px] uppercase text-primary-foreground" onClick={() => newDraftFrom(current)}>Start v{Math.max(...d.versions.map((x) => x.version_number)) + 1} from current</button> : null}</Panel>
      ) : null}

      {tab === "versions" ? (
        <div className="space-y-6">
          <Panel title="Version history" bodyClassName="p-0 sm:p-0">
            <DataTable
              columns={["version", "status", "change", "runs", "passed", "avg cost", "avg time", "published", ""]}
              rows={d.versions.map((v) => {
                const pv = perVersion.find((x) => x.v.id === v.id);
                return [
                  `v${v.version_number}${v.id === pb.current_version_id ? " (current)" : ""}`,
                  <StatusCapsule key="s" tone={v.status === "PUBLISHED" ? "verified" : "attention"}>{v.status.toLowerCase()}</StatusCapsule>,
                  v.change_note || "—",
                  String(pv?.runs ?? 0),
                  pv?.pass == null ? "—" : `${Math.round(pv.pass * 100)}%`,
                  pv?.cost == null ? "—" : fmtUsd(pv.cost),
                  fmtMs(pv?.time ?? null),
                  when(v.published_at),
                  <span key="a" className="flex gap-3">
                    {current && v.id !== current.id ? <button className="mono-label hover:text-foreground" onClick={() => setCompare(v.id)}>compare</button> : null}
                    {canDev && v.status === "PUBLISHED" && v.id !== pb.current_version_id ? <button className="mono-label text-runtime hover:underline" onClick={() => rollback(v.id, v.version_number)}>make current</button> : null}
                    {canDev && v.status === "PUBLISHED" ? <button className="mono-label hover:text-foreground" onClick={() => newDraftFrom(v)}>new draft from this</button> : null}
                  </span>,
                ];
              })}
            />
          </Panel>
          {compare && current ? (() => {
            const other = d.versions.find((v) => v.id === compare)!;
            return <Diff a={{ label: `v${other.version_number}`, purpose: other.purpose, cfg: normalizeConfig(other.configuration) }} b={{ label: `v${current.version_number} (current)`, purpose: current.purpose, cfg: normalizeConfig(current.configuration) }} onClose={() => setCompare(null)} />;
          })() : null}
        </div>
      ) : null}

      {tab === "runs" ? (
        <Panel title="Run history" bodyClassName="p-0 sm:p-0">
          {d.runs.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No runs yet.</p> : (
            <DataTable
              columns={["when", "version", "agent", "status", "checks", "cost", "time", "steps"]}
              rows={d.runs.map((r) => {
                const ev = r.evaluation_summary as any;
                const steps = (r.step_results as PbStepResult[]) ?? [];
                return [
                  when(r.created_at),
                  `v${d.versions.find((v) => v.id === r.playbook_version_id)?.version_number ?? "?"}`,
                  d.linkedAgents.find((a) => a.id === r.agent_id)?.name ?? (r.agent_id ? "unlinked agent" : "—"),
                  <StatusCapsule key="s" tone={r.status === "COMPLETED" ? "verified" : r.status === "RUNNING" ? "runtime" : "blocked"}>{r.status.toLowerCase()}</StatusCapsule>,
                  ev?.total ? `${ev.passed_count}/${ev.total}${ev.passed ? "" : " ✗"}` : "—",
                  fmtUsd(Number(r.cost)),
                  fmtMs(r.latency_ms),
                  <span key="t" className="flex flex-wrap gap-2">{steps.map((s) => s.ai_task_id ? <Link key={s.step_id} to="/app/runs/$id" params={{ id: s.ai_task_id }} className="text-runtime hover:underline">{s.name.slice(0, 18)}</Link> : <span key={s.step_id}>{s.name.slice(0, 18)} ({s.status.toLowerCase()})</span>)}</span>,
                ];
              })}
            />
          )}
        </Panel>
      ) : null}
    </AppShell>
  );
}

function Summary({ cfg }: { cfg: PbConfig }) {
  return (
    <div className="space-y-3 text-sm">
      {cfg.inputs.length ? <p><span className="mono-label mr-2">needs</span>{cfg.inputs.map((i) => i.label || i.name).join(", ")}</p> : null}
      <ol className="space-y-1">{cfg.steps.filter((s) => s.enabled).map((s, i) => <li key={s.id}><span className="mr-2 font-mono text-runtime">{String(i + 1).padStart(2, "0")}</span>{s.name}<span className="ml-2 text-muted-foreground">{s.model === "auto" ? "" : s.model}</span></li>)}</ol>
      {cfg.output.format ? <p><span className="mono-label mr-2">produces</span>{cfg.output.format}</p> : null}
      {cfg.evaluations.length ? <p><span className="mono-label mr-2">checked by</span>{cfg.evaluations.length} rules</p> : null}
    </div>
  );
}

function Diff({ a, b, onClose }: { a: { label: string; purpose: string; cfg: PbConfig }; b: { label: string; purpose: string; cfg: PbConfig }; onClose: () => void }) {
  const lines = (x: { purpose: string; cfg: PbConfig }) => [
    `Purpose: ${x.purpose}`,
    ...x.cfg.inputs.map((i) => `Input ${i.name} (${i.type}${i.required ? ", required" : ""})`),
    ...x.cfg.steps.map((s, i) => `Step ${i + 1}: ${s.name} [${s.type}, ${s.model}${s.enabled ? "" : ", disabled"}] — ${s.instruction}`),
    `Output: ${x.cfg.output.format}`,
    ...x.cfg.evaluations.map((e) => `Check: ${e.type} ${e.value}${e.required ? " (required)" : ""}`),
    ...(x.cfg.constraints ? [`Constraints: ${x.cfg.constraints}`] : []),
  ];
  const la = lines(a); const lb = lines(b);
  return (
    <Panel title={`Changes: ${a.label} → ${b.label}`} action={<button className="mono-label" onClick={onClose}>close</button>}>
      <div className="grid gap-4 md:grid-cols-2">
        {[{ t: a.label, l: la, o: lb, tone: "text-blocked" }, { t: b.label, l: lb, o: la, tone: "text-verified" }].map((c) => (
          <div key={c.t}>
            <div className="mono-label mb-2">{c.t}</div>
            <ul className="space-y-1 text-sm">{c.l.map((x, i) => <li key={i} className={c.o.includes(x) ? "text-muted-foreground" : c.tone}>{c.o.includes(x) ? "" : c.tone === "text-verified" ? "+ " : "− "}{x}</li>)}</ul>
          </div>
        ))}
      </div>
    </Panel>
  );
}
