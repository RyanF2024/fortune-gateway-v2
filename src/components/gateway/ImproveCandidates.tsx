import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { btnGhost, btnPrimary, inputCls } from "@/lib/registry";
import { createCandidate, draftPromptWithAi, startExperiment } from "@/lib/improve.functions";
import { templatesFor, type Check, type Proposal } from "@/lib/improve/screen";
import type { Diagnosis, ImpModel, ImpVersion } from "@/lib/improve/diagnose";
import { CandidateExperience } from "./CandidateExperience";
import { Button } from "@/components/ui/button";

const RANK: Record<string, number> = { VIEWER: 0, OPERATOR: 1, DEVELOPER: 2, ADMIN: 3, ORG_OWNER: 4, PLATFORM_OWNER: 5 };
const tone = (s: string) => (s === "SCREEN_FAILED" ? "blocked" : s === "TESTED" || s === "SAVED_AS_VERSION" ? "verified" : "runtime") as any;

export function CandidatesPanel({ orgId, role, base, label, diagnoses, models }: { orgId: string; role: string | null; base: ImpVersion | undefined; label: (id: string) => string; diagnoses: Diagnosis[]; models: ImpModel[] }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const canDev = (RANK[role ?? ""] ?? 0) >= 2, canAdmin = (RANK[role ?? ""] ?? 0) >= 3;
  const create = useServerFn(createCandidate), draft = useServerFn(draftPromptWithAi), start = useServerFn(startExperiment);
  const [form, setForm] = useState<(Proposal & { title: string; rationale: string; origin: "HUMAN" | "AI" | "TEMPLATE"; rule: string | null }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [cfg, setCfg] = useState({ n: 10, cap: 1 });

  const list = useQuery({
    queryKey: ["candidates", orgId],
    queryFn: async () => {
      const [c, e] = await Promise.all([
        supabase.from("improvement_candidates").select("*").eq("organization_id", orgId).is("eli_metadata", null).order("created_at", { ascending: false }).limit(50),
        supabase.from("replay_experiments").select("id, candidate_id, status, cursor, source_task_ids, spent_usd, created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(100),
      ]);
      return { cands: c.data ?? [], exps: e.data ?? [] };
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["candidates", orgId] });
  const cheapest = [...models].sort((a, b) => Number(a.output_cost_per_unit) - Number(b.output_cost_per_unit))[0]?.model_identifier ?? null;
  const rules = Array.from(new Set(diagnoses.filter((d) => d.versionId === base?.id).map((d) => d.rule)));
  const tpls = base ? (rules.length ? rules.flatMap((r) => templatesFor(r, base, cheapest).map((t) => ({ ...t, rule: r }))) : templatesFor(null, base, cheapest).map((t) => ({ ...t, rule: null }))) : [];

  const submit = async (f: NonNullable<typeof form>) => {
    if (!base) return;
    setBusy(true);
    try {
      const r = await create({ data: { baseVersionId: base.id, title: f.title, rationale: f.rationale, diagnosisRule: f.rule, origin: f.origin, proposal: { system_prompt: f.system_prompt, model_identifier: f.model_identifier || null, reasoning_effort: f.reasoning_effort || null, cache_enabled: f.cache_enabled } } });
      toast[r.screening.pass ? "success" : "error"](r.screening.pass ? "Candidate passed screening" : "Candidate failed screening — see checks");
      setForm(null); refresh();
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  const aiDraft = async () => {
    if (!base || !form) return;
    setBusy(true);
    try { const r = await draft({ data: { baseVersionId: base.id, problem: form.rationale } }); setForm({ ...form, system_prompt: r.prompt, origin: "AI" }); }
    catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  const runTest = async (id: string) => {
    setBusy(true);
    try { const r = await start({ data: { candidateId: id, sampleSize: cfg.n, costCapUsd: cfg.cap } }); nav({ to: "/app/improve/experiments/$id", params: { id: r.id } }); }
    catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };

  return (
    <Panel title="Proposed changes (candidates)" className="mt-6">
      {base && canDev && (
        <div className="mb-4">
          <div className="mono-label">propose a change to {label(base.id)}</div>
          <div className="mt-2 flex flex-wrap gap-2">
            {tpls.map((t) => <button key={t.title} className={btnGhost} disabled={busy} onClick={() => submit({ ...t.proposal, title: t.title, rationale: t.rationale, origin: "TEMPLATE", rule: t.rule })}>+ {t.title}</button>)}
            <button className={btnGhost} onClick={() => setForm({ system_prompt: base.system_prompt, model_identifier: base.model_identifier, reasoning_effort: base.reasoning_effort, cache_enabled: base.cache_enabled, title: "", rationale: "", origin: "HUMAN", rule: rules[0] ?? null })}>+ write my own</button>
          </div>
          {form && (
            <div className="mt-3 space-y-2">
              <input className={inputCls} placeholder="Title, e.g. Shorter, stricter prompt" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <input className={inputCls} placeholder="Why — the problem this fixes" value={form.rationale} onChange={(e) => setForm({ ...form, rationale: e.target.value })} />
              <textarea className={`${inputCls} h-32 font-mono text-xs`} value={form.system_prompt} onChange={(e) => setForm({ ...form, system_prompt: e.target.value, origin: form.origin === "AI" ? "AI" : "HUMAN" })} />
              <div className="flex flex-wrap gap-2">
                <select className={inputCls + " w-auto"} value={form.model_identifier ?? ""} onChange={(e) => setForm({ ...form, model_identifier: e.target.value || null })}>
                  <option value="">tier default model</option>{models.map((m) => <option key={m.model_identifier} value={m.model_identifier}>{m.model_identifier}</option>)}
                </select>
                <select className={inputCls + " w-auto"} value={form.reasoning_effort ?? ""} onChange={(e) => setForm({ ...form, reasoning_effort: e.target.value || null })}>
                  <option value="">tier default thinking</option>{["low", "medium", "high", "xhigh", "max"].map((x) => <option key={x}>{x}</option>)}
                </select>
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={form.cache_enabled} onChange={(e) => setForm({ ...form, cache_enabled: e.target.checked })} /> saved answers</label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className={btnPrimary} disabled={busy || !form.title.trim()} onClick={() => submit(form)}>{busy ? "Working…" : "Submit for screening"}</button>
                <button className={btnGhost} disabled={busy} onClick={aiDraft}>Draft prompt with AI</button>
                <button className={btnGhost} onClick={() => setForm(null)}>Cancel</button>
                {form.origin === "AI" && <StatusCapsule tone="attention">PROPOSED BY AI</StatusCapsule>}
              </div>
            </div>
          )}
        </div>
      )}
      {(list.data?.cands ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No candidates yet. Pick a suggestion above or write your own change.</p> : (
        <ul className="divide-y divide-border">
          {list.data!.cands.map((c: any) => {
            const exps = list.data!.exps.filter((e: any) => e.candidate_id === c.id);
            return (
              <li key={c.id} className="py-3">
                <Button variant="ghost" aria-expanded={open === c.id} aria-controls={`candidate-${c.id}`} className="flex h-auto w-full flex-wrap justify-start gap-2 whitespace-normal text-left" onClick={() => setOpen(open === c.id ? null : c.id)}>
                  <StatusCapsule tone={tone(c.status)}>{c.status.replace(/_/g, " ")}</StatusCapsule>
                  <span className="mono-label">{c.origin}{c.origin === "AI" ? " · proposed by AI" : ""} · {label(c.base_version_id)}</span>
                  <span className="text-sm">{c.title}</span>
                </Button>
                {open === c.id && (
                  <div id={`candidate-${c.id}`} className="mt-2 min-w-0 space-y-2 pl-2">
                    <CandidateExperience orgId={orgId} candidateId={c.id} />
                    {c.rationale && <p className="text-xs text-muted-foreground">{c.rationale}</p>}
                    <ul className="space-y-0.5">{((c.screening?.checks ?? []) as Check[]).map((k) => <li key={k.check} className="font-mono text-[11px]"><span className={k.pass ? "text-verified" : "text-blocked"}>{k.pass ? "✓" : "✗"}</span> {k.check} — <span className="text-muted-foreground">{k.detail}</span></li>)}</ul>
                    {exps.map((e: any) => <Link key={e.id} to="/app/improve/experiments/$id" params={{ id: e.id }} className="block font-mono text-[11px] text-runtime hover:underline">replay test {new Date(e.created_at).toLocaleString()} · {e.status} · {e.cursor}/{e.source_task_ids.length} runs · ${Number(e.spent_usd).toFixed(4)}</Link>)}
                    {canAdmin && c.status !== "SCREEN_FAILED" && c.status !== "SAVED_AS_VERSION" && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs">past runs <input type="number" min={1} max={20} value={cfg.n} onChange={(e) => setCfg({ ...cfg, n: Math.max(1, Math.min(20, Number(e.target.value))) })} className={inputCls + " w-16"} /></label>
                        <label className="text-xs">spending cap $ <input type="number" min={0.01} max={25} step={0.5} value={cfg.cap} onChange={(e) => setCfg({ ...cfg, cap: Math.max(0.01, Math.min(25, Number(e.target.value))) })} className={inputCls + " w-20"} /></label>
                        <button className={btnPrimary} disabled={busy} onClick={() => runTest(c.id)}>Run replay test</button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted-foreground">Screening is fixed rules, never the author's call. A replay test re-runs recent real requests on the current version and the candidate side by side. Replay costs are capped and never appear on invoices or in Economics.</p>
    </Panel>
  );
}
