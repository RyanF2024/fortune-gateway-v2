import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { NoOrg, OrgPicker } from "@/components/gateway/OrgPicker";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast } from "@/lib/org-queries";
import { APP_ENVS, btnGhost, btnPrimary, inputCls, useCurrentOrg, type AppEnv } from "@/lib/registry";

export const Route = createFileRoute("/_authenticated/app/developer")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Developer console — FORTUNE//GATEWAY" },
      { name: "description", content: "Gateway and application IDs, API keys, endpoint preview and request examples." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DeveloperPage,
});

const EXPIRY = [
  ["never", "Never"],
  ["30", "30 days"],
  ["90", "90 days"],
  ["365", "1 year"],
] as const;

const ENDPOINT = "https://gateway.fortune.run/v1";

function keyStatus(k: { status: string; expires_at: string | null }) {
  if (k.status === "ACTIVE" && k.expires_at && new Date(k.expires_at) <= new Date()) return "EXPIRED";
  return k.status;
}

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={btnGhost}
      onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}
    >
      {done ? "Copied" : label}
    </button>
  );
}

function DeveloperPage() {
  const qc = useQueryClient();
  const { orgs, loading, orgId, setOrgId, role } = useCurrentOrg();
  const canDev = atLeast(role, "DEVELOPER");
  const isAdmin = atLeast(role, "ADMIN");
  const [appId, setAppId] = useState("");
  const [gatewayId, setGatewayId] = useState("");
  const [tab, setTab] = useState<"curl" | "ts" | "py">("curl");
  const [form, setForm] = useState({ name: "", env: "DEVELOPMENT" as AppEnv, expiry: "never", bindApp: false });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<{ key: string; name: string } | null>(null);

  const apps = useQuery({
    queryKey: ["applications", orgId, "dev"],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("applications").select("id, name, slug, environment").eq("organization_id", orgId).neq("status", "ARCHIVED").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const gateways = useQuery({
    queryKey: ["gateways", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.from("gateways").select("id, name").eq("organisation_id", orgId).order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
  const keys = useQuery({
    queryKey: ["api-keys", orgId],
    enabled: !!orgId && canDev,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("api_keys")
        .select("id, name, environment, key_prefix, status, expires_at, last_used_at, created_at, revoked_at, application_id")
        .eq("organization_id", orgId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    setAppId((cur) => (apps.data?.some((a) => a.id === cur) ? cur : apps.data?.[0]?.id ?? ""));
  }, [apps.data]);
  useEffect(() => {
    setGatewayId((cur) => (gateways.data?.some((g) => g.id === cur) ? cur : gateways.data?.[0]?.id ?? ""));
  }, [gateways.data]);

  const app = apps.data?.find((a) => a.id === appId);
  useEffect(() => {
    if (app) setForm((f) => ({ ...f, env: app.environment }));
  }, [app]);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 2) return setErr("Name needs at least 2 characters.");
    if (form.bindApp && app && app.environment !== form.env) return setErr(`This application is ${app.environment}; the key must match.`);
    setBusy(true);
    setErr(null);
    const expires = form.expiry === "never" ? null : new Date(Date.now() + Number(form.expiry) * 86400000).toISOString();
    const args: { _org: string; _name: string; _env: AppEnv; _application?: string; _expires_at?: string } = {
      _org: orgId,
      _name: form.name.trim(),
      _env: form.env,
    };
    if (form.bindApp && appId) args._application = appId;
    if (expires) args._expires_at = expires;
    const { data, error } = await supabase.rpc("create_api_key", args);
    setBusy(false);
    if (error) return setErr(error.message);
    const row = data?.[0];
    if (row) setRevealed({ key: row.api_key, name: form.name.trim() });
    setForm((f) => ({ ...f, name: "" }));
    qc.invalidateQueries({ queryKey: ["api-keys"] });
  }

  async function revoke(id: string, name: string) {
    if (!confirm(`Revoke "${name}"? Anything using it will stop working. This can't be undone.`)) return;
    const { error } = await supabase.rpc("revoke_api_key", { _id: id });
    if (error) setErr(error.message);
    qc.invalidateQueries({ queryKey: ["api-keys"] });
  }

  const keyPh = form.env === "PRODUCTION" ? "gw_live_…" : "gw_test_…";
  const headers = `-H "Authorization: Bearer $FORTUNE_GATEWAY_KEY" \\\n  -H "X-Gateway-Id: ${gatewayId || "<gateway-id>"}" \\\n  -H "X-Application-Id: ${appId || "<application-id>"}"`;
  const examples = {
    curl: `curl ${ENDPOINT}/responses \\\n  ${headers} \\\n  -H "Content-Type: application/json" \\\n  -d '{"input": "Summarise this ticket…"}'`,
    ts: `const res = await fetch("${ENDPOINT}/responses", {\n  method: "POST",\n  headers: {\n    Authorization: \`Bearer \${process.env.FORTUNE_GATEWAY_KEY}\`,\n    "X-Gateway-Id": "${gatewayId || "<gateway-id>"}",\n    "X-Application-Id": "${appId || "<application-id>"}",\n    "Content-Type": "application/json",\n  },\n  body: JSON.stringify({ input: "Summarise this ticket…" }),\n});\nconst data = await res.json();`,
    py: `import os, requests\n\nres = requests.post(\n    "${ENDPOINT}/responses",\n    headers={\n        "Authorization": f"Bearer {os.environ['FORTUNE_GATEWAY_KEY']}",\n        "X-Gateway-Id": "${gatewayId || "<gateway-id>"}",\n        "X-Application-Id": "${appId || "<application-id>"}",\n    },\n    json={"input": "Summarise this ticket…"},\n)\nprint(res.json())`,
  };

  return (
    <AppShell live title="Developer console" subtitle="IDs, keys and integration examples for your applications.">
      {!orgId ? <NoOrg loading={loading} /> : (
        <div className="space-y-4">
          <div className="flex justify-end"><OrgPicker orgs={orgs} orgId={orgId} setOrgId={setOrgId} role={role} /></div>

          <Panel title="Identifiers">
            <div className="grid gap-3 md:grid-cols-3">
              <label className="block">
                <span className="mono-label">gateway</span>
                <select className={inputCls + " w-full"} value={gatewayId} onChange={(e) => setGatewayId(e.target.value)} aria-label="Gateway">
                  {!gateways.data?.length && <option value="">No gateways — run the Setup wizard</option>}
                  {(gateways.data ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                {gatewayId && <div className="mt-1 flex items-center gap-2"><code className="truncate font-mono text-[11px] text-muted-foreground">{gatewayId}</code><Copy text={gatewayId} /></div>}
              </label>
              <label className="block">
                <span className="mono-label">application</span>
                <select className={inputCls + " w-full"} value={appId} onChange={(e) => setAppId(e.target.value)} aria-label="Application">
                  {!apps.data?.length && <option value="">No applications yet</option>}
                  {(apps.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                {appId && <div className="mt-1 flex items-center gap-2"><code className="truncate font-mono text-[11px] text-muted-foreground">{appId}</code><Copy text={appId} /></div>}
              </label>
              <div>
                <span className="mono-label">environment</span>
                <div className="mt-2"><StatusCapsule tone={app?.environment === "PRODUCTION" ? "attention" : "runtime"}>{app?.environment ?? "—"}</StatusCapsule></div>
                <p className="mt-2 font-mono text-[11px] text-muted-foreground">Keys are tied to one environment. Development keys never work in production.</p>
              </div>
            </div>
          </Panel>

          <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
            <Panel title="API keys">
              {!canDev ? (
                <p className="text-sm text-muted-foreground">Developers and above can see and manage keys.</p>
              ) : (
                <>
                  {err && <p className="mb-3 text-sm text-blocked">{err}</p>}
                  {keys.isLoading ? <p className="mono-label">loading…</p> : !keys.data?.length ? (
                    <p className="text-sm text-muted-foreground">No keys yet.</p>
                  ) : (
                    <DataTable
                      columns={["name", "key", "env", "expires", "last used", "status", ""]}
                      rows={keys.data.map((k) => {
                        const s = keyStatus(k);
                        return [
                          k.name,
                          <code key="p">{k.key_prefix}••••</code>,
                          k.environment,
                          k.expires_at ? new Date(k.expires_at).toLocaleDateString() : "never",
                          k.last_used_at ? new Date(k.last_used_at).toLocaleString() : "never",
                          <StatusCapsule key="s" tone={s === "ACTIVE" ? "verified" : s === "EXPIRED" ? "attention" : "blocked"}>{s}</StatusCapsule>,
                          s === "ACTIVE" && (k.environment !== "PRODUCTION" || isAdmin) ? (
                            <button key="r" className="text-xs text-muted-foreground hover:text-blocked" onClick={() => revoke(k.id, k.name)}>Revoke</button>
                          ) : null,
                        ];
                      })}
                    />
                  )}
                </>
              )}
            </Panel>

            <Panel title="Create API key">
              {!canDev ? <p className="text-sm text-muted-foreground">Needs developer role.</p> : (
                <form onSubmit={create} className="space-y-3">
                  <label className="block"><span className="mono-label">name</span>
                    <input className={inputCls + " w-full"} placeholder="Production Gateway" value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                  </label>
                  <label className="block"><span className="mono-label">environment</span>
                    <select className={inputCls + " w-full"} value={form.env} onChange={(e) => setForm({ ...form, env: e.target.value as AppEnv })}>
                      {APP_ENVS.map((v) => <option key={v} value={v} disabled={v === "PRODUCTION" && !isAdmin}>{v}{v === "PRODUCTION" && !isAdmin ? " (admins only)" : ""}</option>)}
                    </select>
                  </label>
                  <label className="block"><span className="mono-label">expires</span>
                    <select className={inputCls + " w-full"} value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })}>
                      {EXPIRY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </label>
                  {app && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <input type="checkbox" checked={form.bindApp} onChange={(e) => setForm({ ...form, bindApp: e.target.checked })} />
                      Only for {app.name}
                    </label>
                  )}
                  <button disabled={busy} className={btnPrimary + " w-full"}>Create key</button>
                </form>
              )}
            </Panel>
          </div>

          <Panel title="Integration" action={<StatusCapsule tone="attention">RUNTIME API — PHASE 2</StatusCapsule>}>
            <p className="mb-3 text-sm text-muted-foreground">
              This is a preview of how calls will look. The endpoint is not live yet — requests sent now will not be answered.
            </p>
            <div className="mb-3 flex items-center gap-2">
              <span className="mono-label">endpoint</span>
              <code className="font-mono text-xs">{ENDPOINT}</code>
            </div>
            <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
              <li>Create a key above and store it as <code className="font-mono">FORTUNE_GATEWAY_KEY</code> in your server's secrets ({keyPh}).</li>
              <li>Send the gateway and application IDs with every request.</li>
              <li>Call the gateway from your server only — never put the key in a browser or mobile app.</li>
            </ol>
            <div className="mb-2 flex gap-1" role="tablist">
              {(["curl", "ts", "py"] as const).map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
                  className={`rounded-sm px-2 py-1 font-mono text-[11px] uppercase tracking-[0.12em] ${tab === t ? "bg-graphite text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
                  {t === "curl" ? "cURL" : t === "ts" ? "TypeScript" : "Python"}
                </button>
              ))}
              <span className="ml-auto"><Copy text={examples[tab]} /></span>
            </div>
            <pre className="overflow-x-auto rounded-sm bg-void p-3 font-mono text-[11px] leading-relaxed text-foreground">{examples[tab]}</pre>
          </Panel>
        </div>
      )}

      {revealed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-void/80 px-4" role="dialog" aria-modal="true" aria-label="Your API key">
          <div className="panel w-full max-w-lg p-5">
            <div className="rule-heading text-runtime">your api key</div>
            <p className="mt-2 text-sm text-muted-foreground">"{revealed.name}"</p>
            <code className="mt-3 block break-all rounded-sm bg-void p-3 font-mono text-xs text-foreground">{revealed.key}</code>
            <p className="mt-3 text-sm text-attention">This key will only be shown once. Store it somewhere safe now.</p>
            <div className="mt-4 flex gap-2">
              <Copy text={revealed.key} />
              <button className={btnPrimary} onClick={() => setRevealed(null)}>I've saved it</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
