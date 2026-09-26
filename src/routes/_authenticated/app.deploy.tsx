import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/app/deploy")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Deployment wizard — FORTUNE//GATEWAY" },
      { name: "description", content: "Choose a saved organisation, provider and gateway, then deploy." },
      { property: "og:title", content: "Deployment wizard — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Deploy a saved gateway step by step." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DeployWizard,
});

type Org = { id: string; name: string; environment: string; region: string };
type Prov = { id: string; organisation_id: string; provider: string; key_ref: string };
type Gw = { id: string; organisation_id: string; provider_id: string | null; name: string; strategy: string };
type Dep = { id: string; created_at: string; status: string; rollout: string; canary_percent: number; gateway_id: string };

const STEPS = ["Organisation", "Provider", "Gateway", "Rollout", "Deploy"];

function DeployWizard() {
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [provs, setProvs] = useState<Prov[]>([]);
  const [gws, setGws] = useState<Gw[]>([]);
  const [deps, setDeps] = useState<Dep[]>([]);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState(0);
  const [orgId, setOrgId] = useState("");
  const [provId, setProvId] = useState("");
  const [gwId, setGwId] = useState("");
  const [rollout, setRollout] = useState<"canary" | "full">("canary");
  const [canary, setCanary] = useState(5);
  const [evalGate, setEvalGate] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function load() {
    const [o, p, g, d] = await Promise.all([
      supabase.from("organisations").select("id,name,environment,region").order("created_at", { ascending: false }),
      supabase.from("providers").select("id,organisation_id,provider,key_ref").order("created_at", { ascending: false }),
      supabase.from("gateways").select("id,organisation_id,provider_id,name,strategy").order("created_at", { ascending: false }),
      supabase.from("deployments").select("id,created_at,status,rollout,canary_percent,gateway_id").order("created_at", { ascending: false }).limit(10),
    ]);
    const err = o.error || p.error || g.error || d.error;
    if (err) setError(err.message);
    setOrgs(o.data ?? []);
    setProvs(p.data ?? []);
    setGws(g.data ?? []);
    setDeps(d.data ?? []);
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  const orgProvs = useMemo(() => provs.filter((p) => p.organisation_id === orgId), [provs, orgId]);
  const orgGws = useMemo(() => gws.filter((g) => g.organisation_id === orgId), [gws, orgId]);
  const org = orgs.find((o) => o.id === orgId);
  const prov = provs.find((p) => p.id === provId);
  const gw = gws.find((g) => g.id === gwId);

  const canNext = [!!orgId, !!provId, !!gwId, true][step] ?? false;

  async function deploy() {
    if (!orgId || !provId || !gwId) return;
    setBusy(true);
    setError(null);
    const { data: u } = await supabase.auth.getUser();
    const { error } = await supabase.from("deployments").insert({
      user_id: u.user!.id,
      organisation_id: orgId,
      provider_id: provId,
      gateway_id: gwId,
      rollout,
      canary_percent: rollout === "canary" ? canary : 100,
      eval_gate: evalGate,
    });
    setBusy(false);
    if (error) return setError(error.message);
    setDone(true);
    load();
  }

  function restart() {
    setStep(0);
    setOrgId("");
    setProvId("");
    setGwId("");
    setDone(false);
  }

  const opt = (active: boolean) =>
    `w-full rounded-sm border px-4 py-3 text-left text-sm ${active ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`;

  return (
    <AppShell live title="Deployment wizard" subtitle="Choose a saved organisation, provider and gateway, then deploy.">
      {loading ? (
        <p className="mono-label">loading your setups…</p>
      ) : orgs.length === 0 ? (
        <Panel>
          <p className="text-sm text-muted-foreground">You haven't saved a setup yet. Finish the Setup wizard first.</p>
          <Link to="/app/setup" className="mt-4 inline-block rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            Open Setup wizard
          </Link>
        </Panel>
      ) : (
        <div className="space-y-6">
          <ol className="flex flex-wrap gap-2">
            {STEPS.map((s, i) => (
              <li key={s} className={`rounded-sm border px-3 py-1 font-mono text-xs ${i === step && !done ? "border-primary text-primary" : i < step || done ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"}`}>
                {i + 1}. {s}
              </li>
            ))}
          </ol>

          <Panel>
            {done ? (
              <>
                <p className="mono-label mb-2">deployment queued</p>
                <p className="text-sm text-foreground">
                  {gw?.name} for {org?.name} is queued{rollout === "canary" ? ` at ${canary}% of traffic` : ""}.
                </p>
                <button onClick={restart} className="mt-4 rounded-sm border border-border px-4 py-2 text-sm text-foreground">
                  Deploy another
                </button>
              </>
            ) : (
              <>
                <h2 className="mb-4 font-display text-xl text-foreground">{STEPS[step]}</h2>
                <div className="space-y-2">
                  {step === 0 &&
                    orgs.map((o) => (
                      <button key={o.id} className={opt(o.id === orgId)} onClick={() => { setOrgId(o.id); setProvId(""); setGwId(""); }}>
                        <span className="font-medium">{o.name}</span> <span className="mono-label ml-2">{o.environment} · {o.region}</span>
                      </button>
                    ))}
                  {step === 1 &&
                    (orgProvs.length ? orgProvs.map((p) => (
                      <button key={p.id} className={opt(p.id === provId)} onClick={() => { setProvId(p.id); setGwId(""); }}>
                        <span className="font-medium">{p.provider}</span> <span className="mono-label ml-2">key: {p.key_ref}</span>
                      </button>
                    )) : <p className="text-sm text-muted-foreground">No providers saved for this organisation.</p>)}
                  {step === 2 &&
                    (orgGws.length ? orgGws.map((g) => (
                      <button key={g.id} className={opt(g.id === gwId)} onClick={() => setGwId(g.id)}>
                        <span className="font-medium">{g.name}</span> <span className="mono-label ml-2">{g.strategy}{g.provider_id === provId ? " · uses this provider" : ""}</span>
                      </button>
                    )) : <p className="text-sm text-muted-foreground">No gateways saved for this organisation.</p>)}
                  {step === 3 && (
                    <div className="space-y-4">
                      <div className="flex gap-2">
                        <button className={opt(rollout === "canary")} onClick={() => setRollout("canary")}>Gradual (canary)</button>
                        <button className={opt(rollout === "full")} onClick={() => setRollout("full")}>All at once</button>
                      </div>
                      {rollout === "canary" && (
                        <label className="block space-y-1">
                          <span className="mono-label">start with {canary}% of traffic</span>
                          <input type="range" min={1} max={50} value={canary} onChange={(e) => setCanary(Number(e.target.value))} className="w-full accent-primary" />
                        </label>
                      )}
                      <label className="flex items-center gap-3 text-sm text-foreground">
                        <input type="checkbox" checked={evalGate} onChange={(e) => setEvalGate(e.target.checked)} className="h-4 w-4 accent-primary" />
                        Only continue when evaluations pass
                      </label>
                    </div>
                  )}
                  {step === 4 && (
                    <dl className="divide-y divide-border rounded-sm border border-border text-sm">
                      {[
                        ["Organisation", `${org?.name} · ${org?.environment}`],
                        ["Provider", `${prov?.provider} · ${prov?.key_ref}`],
                        ["Gateway", `${gw?.name} · ${gw?.strategy}`],
                        ["Rollout", `${rollout === "canary" ? `canary ${canary}%` : "full"}${evalGate ? " · eval gate" : ""}`],
                      ].map(([k, v]) => (
                        <div key={k} className="flex justify-between px-4 py-3">
                          <dt className="mono-label">{k}</dt>
                          <dd className="text-foreground">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
                <div className="mt-6 flex justify-between">
                  <button onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0} className="rounded-sm border border-border px-4 py-2 text-sm text-foreground disabled:opacity-40">
                    Back
                  </button>
                  {step < 4 ? (
                    <button onClick={() => setStep((s) => s + 1)} disabled={!canNext} className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
                      Continue
                    </button>
                  ) : (
                    <button onClick={deploy} disabled={busy} className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
                      {busy ? "Deploying…" : "Deploy"}
                    </button>
                  )}
                </div>
              </>
            )}
            {error && <p className="mt-4 text-sm text-blocked">{error}</p>}
          </Panel>

          {deps.length > 0 && (
            <Panel>
              <p className="mono-label mb-3">recent deployments</p>
              <ul className="divide-y divide-border text-sm">
                {deps.map((d) => (
                  <li key={d.id} className="flex justify-between py-2">
                    <span className="text-foreground">{gws.find((g) => g.id === d.gateway_id)?.name ?? "gateway"} · {d.rollout === "canary" ? `canary ${d.canary_percent}%` : "full"}</span>
                    <span className="mono-label">{d.status} · {new Date(d.created_at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
    </AppShell>
  );
}
