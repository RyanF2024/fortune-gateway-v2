import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Panel } from "@/components/gateway/primitives";
import { EVAL_TYPES, INPUT_TYPES, STEP_TYPES, STEP_ROLES, newStepId, normalizeConfig, type PbConfig } from "@/lib/playbooks/types";

const inputCls = "w-full rounded-sm border border-border bg-obsidian px-3 py-2 text-sm";
const smallCls = "rounded-sm border border-border bg-obsidian px-2 py-1.5 text-xs";
const btn = "mono-label hover:text-foreground";

type Draft = { id: string; version_number: number; purpose: string; configuration: unknown; change_note: string };

export function PlaybookEditor({ orgId, draft, canEdit, onSaved }: { orgId: string; draft: Draft; canEdit: boolean; onSaved: () => void }) {
  const [purpose, setPurpose] = useState(draft.purpose);
  const [note, setNote] = useState(draft.change_note);
  const [cfg, setCfg] = useState<PbConfig>(normalizeConfig(draft.configuration));
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setPurpose(draft.purpose); setNote(draft.change_note); setCfg(normalizeConfig(draft.configuration)); setDirty(false); }, [draft.id]);

  const models = useQuery({
    queryKey: ["pb-models", orgId],
    queryFn: async () => (await supabase.from("models").select("model_identifier, name").eq("organization_id", orgId).eq("status", "ACTIVE").order("name")).data ?? [],
  });

  const up = (f: (c: PbConfig) => PbConfig) => { setCfg((c) => f(structuredClone(c))); setDirty(true); };
  const move = <T,>(a: T[], i: number, d: number) => { const j = i + d; if (j < 0 || j >= a.length) return a; const n = [...a]; const t = n[i]!; n[i] = n[j]!; n[j] = t; return n; };

  const save = async () => {
    const names = cfg.inputs.map((i) => i.name);
    if (names.some((n) => !/^[a-zA-Z0-9_]+$/.test(n))) return toast.error("Input names can only use letters, numbers and _"), false;
    if (new Set(names).size !== names.length) return toast.error("Input names must be unique"), false;
    const { error } = await supabase.from("playbook_versions").update({ purpose, configuration: cfg, change_note: note }).eq("id", draft.id);
    if (error) return toast.error(error.message), false;
    setDirty(false); toast.success("Draft saved"); onSaved(); return true;
  };
  const publish = async () => {
    if (dirty && !(await save())) return;
    const { error } = await supabase.rpc("publish_playbook_version", { _version: draft.id, _note: note });
    if (error) return void toast.error(error.message);
    toast.success(`Version ${draft.version_number} published`); onSaved();
  };
  const discard = async () => {
    if (!confirm("Discard this draft? Published versions are not affected.")) return;
    const { error } = await supabase.from("playbook_versions").delete().eq("id", draft.id);
    if (error) return void toast.error(error.message);
    onSaved();
  };

  const dis = !canEdit;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="mono-label">editing draft v{draft.version_number}</span>
        {dirty ? <span className="mono-label text-attention">unsaved changes</span> : null}
        {canEdit ? (
          <span className="ml-auto flex gap-3">
            <button className="rounded-sm border border-border px-3 py-1.5 font-mono text-[11px] uppercase hover:bg-graphite" onClick={save}>Save draft</button>
            <button className="rounded-sm bg-runtime px-3 py-1.5 font-mono text-[11px] uppercase text-primary-foreground" onClick={publish}>Publish v{draft.version_number}</button>
            <button className={`${btn} text-blocked`} onClick={discard}>discard</button>
          </span>
        ) : <span className="text-xs text-muted-foreground">You need developer rights to edit.</span>}
      </div>

      <Panel title="1. Purpose">
        <textarea disabled={dis} className={inputCls} rows={2} value={purpose} onChange={(e) => { setPurpose(e.target.value); setDirty(true); }} placeholder="What this playbook accomplishes" />
        <input disabled={dis} className={`${inputCls} mt-3`} value={cfg.constraints ?? ""} onChange={(e) => up((c) => ({ ...c, constraints: e.target.value }))} placeholder="Constraints (optional), e.g. cite sources, UK English, under 500 words" />
      </Panel>

      <Panel title="2. Inputs">
        <p className="mb-3 text-xs text-muted-foreground">Use an input in a step by writing {"{{"}name{"}}"}.</p>
        <div className="space-y-2">
          {cfg.inputs.map((inp, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 border border-border p-2">
              <input disabled={dis} className={`${smallCls} w-32 font-mono`} value={inp.name} onChange={(e) => up((c) => { c.inputs[i]!.name = e.target.value; return c; })} placeholder="name" />
              <input disabled={dis} className={`${smallCls} flex-1`} value={inp.label} onChange={(e) => up((c) => { c.inputs[i]!.label = e.target.value; return c; })} placeholder="Label" />
              <select disabled={dis} className={smallCls} value={inp.type} onChange={(e) => up((c) => { c.inputs[i]!.type = e.target.value as never; return c; })}>{INPUT_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select>
              <label className="text-xs"><input disabled={dis} type="checkbox" checked={inp.required} onChange={(e) => up((c) => { c.inputs[i]!.required = e.target.checked; return c; })} /> required</label>
              {canEdit ? <button className={`${btn} text-blocked`} onClick={() => up((c) => ({ ...c, inputs: c.inputs.filter((_, k) => k !== i) }))}>remove</button> : null}
            </div>
          ))}
        </div>
        {canEdit ? <button className={`${btn} mt-3`} onClick={() => up((c) => ({ ...c, inputs: [...c.inputs, { name: `input_${c.inputs.length + 1}`, label: "", type: "text", required: false }] }))}>+ add input</button> : null}
      </Panel>

      <Panel title="3. Steps">
        <div className="space-y-3">
          {cfg.steps.map((s, i) => (
            <div key={s.id} className={`border border-border p-3 ${s.enabled ? "" : "opacity-50"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm text-runtime">{String(i + 1).padStart(2, "0")}</span>
                <input disabled={dis} className={`${smallCls} flex-1 text-sm`} value={s.name} onChange={(e) => up((c) => { c.steps[i]!.name = e.target.value; return c; })} placeholder="Step name" />
                <select disabled={dis} className={smallCls} value={s.type} onChange={(e) => up((c) => { c.steps[i]!.type = e.target.value as never; return c; })}>{STEP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
                <select disabled={dis} className={smallCls} value={s.role ?? ""} onChange={(e) => up((c) => { if (e.target.value) c.steps[i]!.role = e.target.value; else delete c.steps[i]!.role; return c; })}>
                  <option value="">role: none</option>
                  {STEP_ROLES.map((r) => <option key={r} value={r}>role: {r}</option>)}
                </select>
                <select disabled={dis} className={smallCls} value={s.model} onChange={(e) => up((c) => { c.steps[i]!.model = e.target.value; return c; })}>
                  <option value="auto">model: automatic</option>
                  {(models.data ?? []).map((m) => <option key={m.model_identifier} value={m.model_identifier}>{m.name}</option>)}
                </select>
              </div>
              <textarea disabled={dis} className={`${inputCls} mt-2`} rows={3} value={s.instruction} onChange={(e) => up((c) => { c.steps[i]!.instruction = e.target.value; return c; })} placeholder="What should happen in this step?" />
              {canEdit ? (
                <div className="mt-2 flex gap-4">
                  <button className={btn} onClick={() => up((c) => ({ ...c, steps: move(c.steps, i, -1) }))}>↑ up</button>
                  <button className={btn} onClick={() => up((c) => ({ ...c, steps: move(c.steps, i, 1) }))}>↓ down</button>
                  <button className={btn} onClick={() => up((c) => { c.steps[i]!.enabled = !c.steps[i]!.enabled; return c; })}>{s.enabled ? "disable" : "enable"}</button>
                  <button className={`${btn} text-blocked`} onClick={() => up((c) => ({ ...c, steps: c.steps.filter((_, k) => k !== i) }))}>remove</button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
        {canEdit ? <button className={`${btn} mt-3`} onClick={() => up((c) => ({ ...c, steps: [...c.steps, { id: newStepId(), name: "", type: "generate", instruction: "", model: "auto", enabled: true }] }))}>+ add step</button> : null}
        <p className="mt-3 text-xs text-muted-foreground">Each step runs through Gateway in order and sees the results of earlier steps. “Automatic” uses your organisation's normal routing.</p>
      </Panel>

      <Panel title="4. Output">
        <input disabled={dis} className={inputCls} value={cfg.output.format} onChange={(e) => up((c) => ({ ...c, output: { ...c.output, format: e.target.value } }))} placeholder="Expected output, e.g. One-page report with 3 recommendations" />
      </Panel>

      <Panel title="5. Evaluation">
        <p className="mb-3 text-xs text-muted-foreground">Fixed checks run on every result. Required checks decide whether a run passes.</p>
        <div className="space-y-2">
          {cfg.evaluations.map((ev, i) => {
            const meta = EVAL_TYPES.find((t) => t.v === ev.type);
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 border border-border p-2">
                <select disabled={dis} className={smallCls} value={ev.type} onChange={(e) => up((c) => { c.evaluations[i]!.type = e.target.value as never; return c; })}>{EVAL_TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select>
                {meta?.hint ? <input disabled={dis} className={`${smallCls} flex-1`} value={ev.value} onChange={(e) => up((c) => { c.evaluations[i]!.value = e.target.value; return c; })} placeholder={meta.hint} /> : <span className="flex-1" />}
                <label className="text-xs"><input disabled={dis} type="checkbox" checked={ev.required} onChange={(e) => up((c) => { c.evaluations[i]!.required = e.target.checked; return c; })} /> required</label>
                {canEdit ? <button className={`${btn} text-blocked`} onClick={() => up((c) => ({ ...c, evaluations: c.evaluations.filter((_, k) => k !== i) }))}>remove</button> : null}
              </div>
            );
          })}
        </div>
        {canEdit ? <button className={`${btn} mt-3`} onClick={() => up((c) => ({ ...c, evaluations: [...c.evaluations, { name: "", type: "min_length", value: "200", required: true }] }))}>+ add check</button> : null}
      </Panel>

      <Panel title="6. Review">
        <input disabled={dis} className={inputCls} value={note} onChange={(e) => { setNote(e.target.value); setDirty(true); }} placeholder="What changed in this version? (shown in version history)" />
        <p className="mt-3 text-sm text-muted-foreground">{cfg.inputs.length} inputs · {cfg.steps.filter((s) => s.enabled).length} active steps · {cfg.evaluations.length} checks. Published versions can't be changed — edits always go into a new version.</p>
      </Panel>
    </div>
  );
}
