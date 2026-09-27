import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { checkProviderHealth } from "@/lib/provider-health.functions";

const LIVE_TYPES = ["OPENAI", "ANTHROPIC", "GOOGLE"];
const healthTone = (h: string) => (h === "HEALTHY" ? "verified" : h === "DEGRADED" ? "attention" : h === "DOWN" ? "blocked" : "runtime") as "verified" | "attention" | "blocked" | "runtime";
import { AppShell } from "@/components/gateway/AppShell";
import { NoOrg, OrgPicker, ReadOnlyNote } from "@/components/gateway/OrgPicker";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast } from "@/lib/org-queries";
import { btnGhost, btnPrimary, inputCls, PROVIDER_TYPES, slugify, statusTone, useCurrentOrg, type ProviderType } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/providers")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Providers — FORTUNE//GATEWAY" },
      { name: "description", content: "Model providers, connection mode and credential status. Keys are never shown." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProvidersPage,
});

function ProvidersPage() {
  const qc = useQueryClient();
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const canEdit = atLeast(role, "DEVELOPER");
  const isAdmin = atLeast(role, "ADMIN");
  const [type, setType] = useState<ProviderType>("OPENAI");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"BYOK" | "GATEWAY_MANAGED">("BYOK");
  const [keyFor, setKeyFor] = useState<string | null>(null);
  const [secret, setSecret] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);
  const [checkMsg, setCheckMsg] = useState<Record<string, string>>({});
  const runCheck = useServerFn(checkProviderHealth);

  const providers = useQuery({
    queryKey: ["providers", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("providers")
        .select("id, name, slug, provider, provider_type, status, connection_mode, key_ref, created_at, updated_at, health_status, health_checked_at, health_latency_ms, health_error, models(count)")
        .eq("organisation_id", orgId)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const { data: u } = await supabase.auth.getUser();
    const label = name.trim() || type.charAt(0) + type.slice(1).toLowerCase();
    const { error } = await supabase.from("providers").insert({
      organisation_id: orgId,
      user_id: u.user!.id,
      provider: type.toLowerCase(),
      provider_type: type,
      name: label,
      slug: slugify(label),
      connection_mode: mode,
      status: mode === "GATEWAY_MANAGED" ? "CONFIGURED" : "NOT_CONFIGURED",
    });
    if (error) setErr(error.message);
    else setName("");
    qc.invalidateQueries({ queryKey: ["providers"] });
    setBusy(false);
  }

  async function saveKey(id: string) {
    setBusy(true);
    setErr(null);
    const { error } = await supabase.rpc("set_provider_credential", { _provider: id, _secret: secret.trim() });
    setSecret("");
    if (error) setErr(error.message);
    else setKeyFor(null);
    qc.invalidateQueries({ queryKey: ["providers"] });
    setBusy(false);
  }

  async function setStatus(id: string, status: "DISABLED" | "CONFIGURED") {
    const { error } = await supabase.from("providers").update({ status }).eq("id", id);
    if (error) setErr(error.message);
    qc.invalidateQueries({ queryKey: ["providers"] });
  }

  async function check(id: string) {
    setChecking(id);
    setErr(null);
    try {
      const r = await runCheck({ data: { providerId: id } });
      setCheckMsg((m) => ({ ...m, [id]: r.error ? r.error : `${r.available} registered models available, ${r.unavailable} not found · ${r.latencyMs}ms` }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Check failed");
    }
    setChecking(null);
    qc.invalidateQueries({ queryKey: ["providers"] });
    qc.invalidateQueries({ queryKey: ["models"] });
  }

  const list = providers.data ?? [];

  return (
    <AppShell live title="Providers" subtitle="Where models come from. Keys are write-only — nobody can read them back.">
      {!orgId ? <NoOrg loading={loading} /> : (
        <>
          <div className="mb-4 flex items-center justify-between">
            <span className="mono-label">{list.length} providers</span>
            <OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} />
          </div>
          {err && <p className="mb-3 text-sm text-blocked">{err}</p>}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((p) => (
              <div key={p.id} className="panel p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="mono-label">{p.provider_type}</div>
                    <div className="mt-1 text-lg font-medium">{p.name ?? p.provider}</div>
                  </div>
                  <StatusCapsule tone={statusTone(p.status)}>{p.status.replace("_", " ")}</StatusCapsule>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-y-1 font-mono text-[11px]">
                  <dt className="text-muted-foreground">connection</dt><dd>{p.connection_mode.replace("_", " ")}</dd>
                  <dt className="text-muted-foreground">credential</dt><dd>{p.connection_mode === "GATEWAY_MANAGED" ? "managed" : p.status === "CONFIGURED" || p.key_ref.startsWith("••") ? p.key_ref || "set" : "none"}</dd>
                  <dt className="text-muted-foreground">configured</dt><dd>{new Date(p.updated_at).toLocaleDateString()}</dd>
                  <dt className="text-muted-foreground">live calls</dt><dd>{p.slug === "lovable-ai" || LIVE_TYPES.includes(p.provider_type) ? "supported" : "not yet"}</dd>
                  <dt className="text-muted-foreground">health</dt>
                  <dd><StatusCapsule tone={healthTone(p.health_status)}>{p.health_status}</StatusCapsule></dd>
                  {p.health_checked_at && (<><dt className="text-muted-foreground">last check</dt><dd>{new Date(p.health_checked_at).toLocaleString()}{p.health_latency_ms != null ? ` · ${p.health_latency_ms}ms` : ""}</dd></>)}
                </dl>
                {(checkMsg[p.id] || p.health_error) && <p className="mt-2 font-mono text-[10px] text-muted-foreground">{checkMsg[p.id] ?? p.health_error}</p>}
                <dl className="hidden">
                  <dt className="text-muted-foreground">models</dt><dd>{(p.models as unknown as { count: number }[])?.[0]?.count ?? 0}</dd>
                </dl>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {isAdmin && (
                      <button className={btnGhost} disabled={checking === p.id} onClick={() => check(p.id)}>{checking === p.id ? "Checking…" : "Check connection"}</button>
                    )}
                    {isAdmin && p.connection_mode === "BYOK" && (
                      <button className={btnGhost} onClick={() => { setKeyFor(keyFor === p.id ? null : p.id); setSecret(""); }}>
                        {p.key_ref.startsWith("••") ? "Replace key" : "Set key"}
                      </button>
                    )}
                    {p.status === "DISABLED" ? (
                      <button className={btnGhost} onClick={() => setStatus(p.id, "CONFIGURED")}>Enable</button>
                    ) : (
                      <button className={btnGhost} onClick={() => confirm("Disable this provider?") && setStatus(p.id, "DISABLED")}>Disable</button>
                    )}
                  </div>
                )}
                {keyFor === p.id && (
                  <div className="mt-3 space-y-2">
                    <input className={inputCls + " w-full"} type="password" autoComplete="off" placeholder="Paste API key" value={secret} onChange={(e) => setSecret(e.target.value)} aria-label="API key" />
                    <button disabled={busy || secret.trim().length < 8} className={btnPrimary + " w-full"} onClick={() => saveKey(p.id)}>Store key securely</button>
                    <p className="font-mono text-[10px] text-muted-foreground">Stored server-side. Only the last 4 characters are ever shown.</p>
                  </div>
                )}
              </div>
            ))}
            <div className="panel p-4">
              <div className="mono-label mb-2">add provider</div>
              {canEdit ? (
                <form onSubmit={add} className="space-y-2">
                  <select className={inputCls + " w-full"} value={type} onChange={(e) => setType(e.target.value as ProviderType)} aria-label="Provider type">
                    {PROVIDER_TYPES.map((t) => <option key={t}>{t}</option>)}
                  </select>
                  <input className={inputCls + " w-full"} placeholder="Label (optional)" value={name} onChange={(e) => setName(e.target.value)} aria-label="Provider label" maxLength={60} />
                  <select className={inputCls + " w-full"} value={mode} onChange={(e) => setMode(e.target.value as "BYOK" | "GATEWAY_MANAGED")} aria-label="Connection mode">
                    <option value="BYOK">Bring your own key</option>
                    <option value="GATEWAY_MANAGED">Gateway managed</option>
                  </select>
                  <button disabled={busy} className={btnPrimary + " w-full"}>Add provider</button>
                </form>
              ) : <ReadOnlyNote />}
            </div>
          </div>
          <Panel className="mt-4" title="Status">
            <p className="text-sm text-muted-foreground">OpenAI, Anthropic and Google providers with a stored key now serve live requests using your own key. "Check connection" confirms the key works and marks which of your registered models the provider actually offers. Other provider types are saved but can't serve requests yet.</p>
          </Panel>
        </>
      )}
    </AppShell>
  );
}
