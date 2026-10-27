import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { AppShell } from "@/components/gateway/AppShell";
import { ModelEvaluationPanel } from "@/components/gateway/ModelEvaluationPanel";
import { NoOrg, OrgPicker, ReadOnlyNote } from "@/components/gateway/OrgPicker";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast } from "@/lib/org-queries";
import { btnGhost, btnPrimary, CAPABILITIES, inputCls, statusTone, useCurrentOrg, type ModelStatus } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/models")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Models — FORTUNE//GATEWAY" },
      { name: "description", content: "Model registry: capabilities, context window and cost configuration per provider." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ModelsPage,
});

const schema = z.object({
  provider_id: z.string().uuid("Pick a provider"),
  name: z.string().trim().min(2, "Name needs at least 2 characters").max(80),
  model_identifier: z.string().trim().min(2, "Model ID is required").max(120).regex(/^[A-Za-z0-9._:/-]+$/, "Model ID can only use letters, numbers and . _ : / -"),
  context_window: z.coerce.number().int("Context window must be a whole number").min(1, "Context window must be at least 1").max(100_000_000),
  input_cost_per_unit: z.coerce.number().min(0, "Costs can't be negative").max(10_000),
  output_cost_per_unit: z.coerce.number().min(0, "Costs can't be negative").max(10_000),
  capabilities: z.array(z.string()).min(1, "Pick at least one capability"),
});

const empty = { provider_id: "", name: "", model_identifier: "", context_window: "128000", input_cost_per_unit: "0", output_cost_per_unit: "0", capabilities: ["text"] as string[] };

function ModelsPage() {
  const qc = useQueryClient();
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const canEdit = atLeast(role, "DEVELOPER");
  const [form, setForm] = useState(empty);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [provFilter, setProvFilter] = useState("all");

  const providers = useQuery({
    queryKey: ["providers", orgId, "lite"],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("providers").select("id, name, provider, provider_type").eq("organisation_id", orgId).order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
  const models = useQuery({
    queryKey: ["models", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("models")
        .select("id, name, model_identifier, status, availability, capabilities, context_window, input_cost_per_unit, output_cost_per_unit, provider_id, providers(name, provider_type)")
        .eq("organization_id", orgId)
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  async function add(e: FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse({ ...form, provider_id: form.provider_id || providers.data?.[0]?.id });
    if (!parsed.success) return setErr(parsed.error.issues[0]?.message ?? "Check the form");
    setBusy(true);
    setErr(null);
    const { error } = await supabase.from("models").insert({ ...parsed.data, organization_id: orgId });
    if (error) setErr(error.code === "23505" ? "That provider already has this model ID." : error.message);
    else setForm({ ...empty, provider_id: form.provider_id });
    qc.invalidateQueries({ queryKey: ["models"] });
    qc.invalidateQueries({ queryKey: ["providers"] });
    setBusy(false);
  }

  async function setStatus(id: string, status: ModelStatus) {
    const { error } = await supabase.from("models").update({ status }).eq("id", id);
    if (error) setErr(error.message);
    qc.invalidateQueries({ queryKey: ["models"] });
  }

  const rows = (models.data ?? []).filter((m) => provFilter === "all" || m.provider_id === provFilter);
  const fmt = (n: number) => `$${Number(n).toFixed(Number(n) < 1 ? 3 : 2)}`;

  return (
    <AppShell live title="Models" subtitle="Costs are stored per model on the server — USD per 1M tokens.">
      {!orgId ? <NoOrg loading={loading} /> : (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Panel
            title={`Models (${rows.length})`}
            action={
              <div className="flex gap-2">
                <select className={inputCls + " py-1 text-xs"} value={provFilter} onChange={(e) => setProvFilter(e.target.value)} aria-label="Provider filter">
                  <option value="all">All providers</option>
                  {(providers.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name ?? p.provider}</option>)}
                </select>
                <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} />
              </div>
            }
          >
            {models.isLoading ? <p className="mono-label">loading…</p> : rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No models yet.</p>
            ) : (
              <DataTable
                columns={["model", "provider", "capabilities", "context", "in / out per 1M", "status", ""]}
                rows={rows.map((m) => [
                  <div key="n"><div className="text-foreground">{m.name}</div><div className="text-muted-foreground">{m.model_identifier}</div>{m.availability !== "UNKNOWN" && <div className={m.availability === "AVAILABLE" ? "text-verified" : "text-blocked"}>{m.availability === "AVAILABLE" ? "offered by provider" : "not offered by provider"}</div>}</div>,
                  m.providers?.name ?? m.providers?.provider_type ?? "—",
                  <div key="c" className="flex flex-wrap gap-1">{m.capabilities.map((c) => <span key={c} className="rounded-sm bg-graphite px-1.5 py-0.5 text-[10px]">{c}</span>)}</div>,
                  m.context_window >= 1000 ? `${Math.round(m.context_window / 1000)}k` : String(m.context_window),
                  `${fmt(m.input_cost_per_unit)} / ${fmt(m.output_cost_per_unit)}`,
                  <StatusCapsule key="s" tone={statusTone(m.status)}>{m.status}</StatusCapsule>,
                  canEdit ? (
                    <select key="x" className={inputCls + " py-1 text-xs"} value={m.status} onChange={(e) => setStatus(m.id, e.target.value as ModelStatus)} aria-label={`Status for ${m.name}`}>
                      {(["ACTIVE", "DEPRECATED", "DISABLED"] as const).map((s) => <option key={s}>{s}</option>)}
                    </select>
                  ) : null,
                ])}
              />
            )}
          </Panel>
          <Panel title="Add model">
            {!canEdit ? <ReadOnlyNote /> : !providers.data?.length ? (
              <p className="text-sm text-muted-foreground">Models belong to a provider. <Link to="/app/providers" className="text-runtime underline">Add a provider</Link> first.</p>
            ) : (
              <form onSubmit={add} className="space-y-2">
                <select className={inputCls + " w-full"} value={form.provider_id || providers.data[0]!.id} onChange={(e) => setForm({ ...form, provider_id: e.target.value })} aria-label="Provider">
                  {providers.data.map((p) => <option key={p.id} value={p.id}>{p.name ?? p.provider} · {p.provider_type}</option>)}
                </select>
                <input className={inputCls + " w-full"} placeholder="Display name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Model name" />
                <input className={inputCls + " w-full"} placeholder="Model ID, e.g. gpt-5-mini" value={form.model_identifier} onChange={(e) => setForm({ ...form, model_identifier: e.target.value })} aria-label="Model ID" />
                <label className="block"><span className="mono-label">context window (tokens)</span>
                  <input className={inputCls + " w-full"} inputMode="numeric" value={form.context_window} onChange={(e) => setForm({ ...form, context_window: e.target.value })} />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label><span className="mono-label">input $/1M</span><input className={inputCls + " w-full"} inputMode="decimal" value={form.input_cost_per_unit} onChange={(e) => setForm({ ...form, input_cost_per_unit: e.target.value })} /></label>
                  <label><span className="mono-label">output $/1M</span><input className={inputCls + " w-full"} inputMode="decimal" value={form.output_cost_per_unit} onChange={(e) => setForm({ ...form, output_cost_per_unit: e.target.value })} /></label>
                </div>
                <div>
                  <span className="mono-label">capabilities</span>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {CAPABILITIES.map((c) => {
                      const on = form.capabilities.includes(c);
                      return (
                        <button type="button" key={c} aria-pressed={on} onClick={() => setForm({ ...form, capabilities: on ? form.capabilities.filter((x) => x !== c) : [...form.capabilities, c] })}
                          className={btnGhost + (on ? " border-runtime text-runtime" : "")}>{c}</button>
                      );
                    })}
                  </div>
                </div>
                {err && <p className="text-sm text-blocked">{err}</p>}
                <button disabled={busy} className={btnPrimary + " w-full"}>Add model</button>
              </form>
            )}
          </Panel>
          <div className="lg:col-span-2"><ModelEvaluationPanel orgId={orgId} models={models.data ?? []} /></div>
        </div>
      )}
    </AppShell>
  );
}
