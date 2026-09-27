import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/app/setup")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Setup wizard — FORTUNE//GATEWAY" },
      { name: "description", content: "Walk through your gateway deployment step by step: organisation, provider, routing, guardrails and rollout." },
      { property: "og:title", content: "Setup wizard — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Step-by-step deployment setup for your AI gateway." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SetupWizard,
});

type Config = {
  orgName: string;
  environment: "development" | "staging" | "production";
  region: string;
  provider: string;
  keyRef: string;
  gatewayName: string;
  strategy: "deterministic" | "cost" | "latency";
  fallback: boolean;
  maxCostPerRequest: string;
  piiRedaction: boolean;
  budgetCap: string;
  rollout: "canary" | "full";
  canaryPercent: number;
  evalGate: boolean;
};

const DEFAULTS: Config = {
  orgName: "",
  environment: "development",
  region: "eu-west",
  provider: "",
  keyRef: "",
  gatewayName: "",
  strategy: "deterministic",
  fallback: true,
  maxCostPerRequest: "0.05",
  piiRedaction: true,
  budgetCap: "500",
  rollout: "canary",
  canaryPercent: 5,
  evalGate: true,
};

const STEPS = [
  { id: "org", label: "Organisation", hint: "Name your workspace and pick where it runs." },
  { id: "provider", label: "Provider", hint: "Connect the model provider your gateway will call." },
  { id: "routing", label: "Routing", hint: "Decide how requests are routed — deterministic rules first." },
  { id: "guardrails", label: "Guardrails", hint: "Protected limits that AI can never override." },
  { id: "rollout", label: "Rollout", hint: "Choose how the deployment goes live." },
  { id: "review", label: "Review", hint: "Check everything, then launch." },
] as const;

const STORAGE_KEY = "fg.setup-wizard.v1";

function validate(step: number, c: Config): string | null {
  if (step === 0 && c.orgName.trim().length < 2) return "Enter an organisation name (at least 2 characters).";
  if (step === 1 && !c.provider) return "Pick a provider.";
  if (step === 1 && c.keyRef.trim().length < 3) return "Enter a name for the stored key (the key itself is never shown here).";
  if (step === 2 && c.gatewayName.trim().length < 2) return "Give the gateway a name (at least 2 characters).";
  if (step === 2 && !(Number(c.maxCostPerRequest) > 0)) return "Max cost per request must be greater than 0.";
  if (step === 3 && !(Number(c.budgetCap) > 0)) return "Monthly budget cap must be greater than 0.";
  return null;
}

function SetupWizard() {
  const [config, setConfig] = useState<Config>(DEFAULTS);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [launched, setLaunched] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id ?? null;
      setUserId(uid);
      if (uid) {
        const { data } = await supabase
          .from("setup_wizard_progress")
          .select("config, step, launched")
          .eq("user_id", uid)
          .maybeSingle();
        if (data) {
          setConfig({ ...DEFAULTS, ...((data.config as Partial<Config>) ?? {}) });
          setStep(Math.min(Math.max(data.step, 0), STEPS.length - 1));
          setLaunched(data.launched);
        }
      }
      localStorage.removeItem(STORAGE_KEY);
      setLoaded(true);
    })();
  }, []);

  useEffect(() => {
    if (!loaded || !userId) return;
    setSaveState("saving");
    const t = setTimeout(async () => {
      const { error } = await supabase.from("setup_wizard_progress").upsert({
        user_id: userId,
        config: config as never,
        step,
        launched,
        updated_at: new Date().toISOString(),
      });
      setSaveState(error ? "error" : "saved");
    }, 600);
    return () => clearTimeout(t);
  }, [config, step, launched, loaded, userId]);

  const set = <K extends keyof Config>(k: K, v: Config[K]) => {
    setConfig((c) => ({ ...c, [k]: v }));
    setError(null);
  };

  const next = () => {
    const err = validate(step, config);
    if (err) return setError(err);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };
  const back = () => {
    setError(null);
    setStep((s) => Math.max(s - 1, 0));
  };
  const goTo = (i: number) => {
    for (let s = 0; s < i; s++) {
      const err = validate(s, config);
      if (err) {
        setStep(s);
        return setError(err);
      }
    }
    setError(null);
    setStep(i);
  };
  const [launching, setLaunching] = useState(false);
  const launch = async () => {
    if (!userId) return setError("You need to be signed in.");
    setLaunching(true);
    setError(null);
    try {
      const { data: org, error: e1 } = await supabase
        .from("organisations")
        .insert({ user_id: userId, name: config.orgName.trim(), environment: config.environment, region: config.region })
        .select("id").single();
      if (e1) throw e1;
      const { data: prov, error: e2 } = await supabase
        .from("providers")
        .insert({
          user_id: userId,
          organisation_id: org.id,
          provider: config.provider,
          name: config.provider,
          provider_type: (["openai", "anthropic", "google"].includes(config.provider) ? config.provider.toUpperCase() : "CUSTOM") as "OPENAI" | "ANTHROPIC" | "GOOGLE" | "CUSTOM",
          key_ref: config.keyRef.trim(),
        })
        .select("id").single();
      if (e2) throw e2;
      const { error: e3 } = await supabase.from("gateways").insert({
        user_id: userId,
        organisation_id: org.id,
        provider_id: prov.id,
        name: config.gatewayName.trim(),
        strategy: config.strategy,
        fallback: config.fallback,
        max_cost_per_request: Number(config.maxCostPerRequest),
        pii_redaction: config.piiRedaction,
        budget_cap: Number(config.budgetCap),
      });
      if (e3) throw e3;
      setLaunched(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save your setup. Please try again.");
    } finally {
      setLaunching(false);
    }
  };
  const reset = () => {
    setConfig(DEFAULTS);
    setStep(0);
    setLaunched(false);
    setError(null);
  };

  const current = STEPS[step] ?? STEPS[0];

  return (
    <AppShell title="Setup wizard" subtitle="Walk through your deployment step by step. Progress is saved to your account automatically.">
      {!loaded ? <p className="mono-label">loading your progress…</p> : (
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav aria-label="Setup steps">
          <ol className="space-y-1">
            {STEPS.map((s, i) => {
              const done = i < step || launched;
              const active = i === step && !launched;
              return (
                <li key={s.id}>
                  <button
                    onClick={() => !launched && goTo(i)}
                    className={`flex w-full items-center gap-3 rounded-sm border px-3 py-2 text-left text-sm transition-colors ${
                      active
                        ? "border-primary bg-primary/10 text-foreground"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs ${
                        done ? "border-primary bg-primary text-primary-foreground" : active ? "border-primary text-primary" : "border-border"
                      }`}
                    >
                      {done ? "✓" : i + 1}
                    </span>
                    {s.label}
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-border">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${launched ? 100 : (step / (STEPS.length - 1)) * 100}%` }}
            />
          </div>
        </nav>

        {launched ? (
          <Panel>
            <p className="mono-label mb-2">setup saved</p>
            <h2 className="font-display text-2xl text-foreground">{config.orgName} is ready to go</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              The organisation, provider and gateway "{config.gatewayName}" are saved to your account. Deploy them from the Deployment wizard.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link to="/app/deploy" className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
                Open Deployment wizard
              </Link>
              <Link to="/app/troubleshoot" className="rounded-sm border border-border px-4 py-2 text-sm text-foreground">
                Something wrong? Troubleshoot
              </Link>
              <button onClick={reset} className="rounded-sm border border-border px-4 py-2 text-sm text-muted-foreground">
                Start a new setup
              </button>
            </div>
          </Panel>
        ) : (
          <Panel>
            <p className="mono-label">
              step {step + 1} of {STEPS.length}
            </p>
            <h2 className="mt-1 font-display text-2xl text-foreground">{current.label}</h2>
            <p className="mb-6 text-sm text-muted-foreground">{current.hint}</p>

            <div className="space-y-5">
              {step === 0 && (
                <>
                  <Field label="Organisation name">
                    <input className={inputCls} value={config.orgName} onChange={(e) => set("orgName", e.target.value)} placeholder="Acme Inc." />
                  </Field>
                  <Field label="Environment">
                    <Choice value={config.environment} onChange={(v) => set("environment", v)} options={[["development", "Development"], ["staging", "Staging"], ["production", "Production"]]} />
                  </Field>
                  <Field label="Region">
                    <select className={inputCls} value={config.region} onChange={(e) => set("region", e.target.value)}>
                      <option value="eu-west">EU West</option>
                      <option value="us-east">US East</option>
                      <option value="af-south">Africa South</option>
                      <option value="ap-southeast">Asia Pacific</option>
                    </select>
                  </Field>
                </>
              )}

              {step === 1 && (
                <>
                  <Field label="Provider">
                    <Choice value={config.provider} onChange={(v) => set("provider", v)} options={[["openai", "OpenAI"], ["anthropic", "Anthropic"], ["google", "Google"], ["self-hosted", "Self-hosted"]]} />
                  </Field>
                  <Field label="Stored key name" help="A label for the key kept in your secure vault — never paste the key itself here.">
                    <input className={inputCls} value={config.keyRef} onChange={(e) => set("keyRef", e.target.value)} placeholder="PROVIDER_API_KEY" />
                  </Field>
                </>
              )}

              {step === 2 && (
                <>
                  <Field label="Gateway name">
                    <input className={inputCls} value={config.gatewayName} onChange={(e) => set("gatewayName", e.target.value)} placeholder="primary-gateway" />
                  </Field>
                  <Field label="Routing strategy">
                    <Choice value={config.strategy} onChange={(v) => set("strategy", v)} options={[["deterministic", "Deterministic rules"], ["cost", "Lowest cost"], ["latency", "Lowest latency"]]} />
                  </Field>
                  <Toggle label="Fall back to a backup provider if the primary fails" checked={config.fallback} onChange={(v) => set("fallback", v)} />
                  <Field label="Max cost per request (USD)">
                    <input className={inputCls} type="number" step="0.01" min="0" value={config.maxCostPerRequest} onChange={(e) => set("maxCostPerRequest", e.target.value)} />
                  </Field>
                </>
              )}

              {step === 3 && (
                <>
                  <Toggle label="Redact personal information before it reaches the model" checked={config.piiRedaction} onChange={(v) => set("piiRedaction", v)} />
                  <Field label="Monthly budget cap (USD)" help="Hard stop — enforced by rules, never by AI.">
                    <input className={inputCls} type="number" min="0" value={config.budgetCap} onChange={(e) => set("budgetCap", e.target.value)} />
                  </Field>
                  <p className="rounded-sm border border-border p-3 text-xs text-muted-foreground">
                    Permissions, billing, tenant isolation and audit logs are always protected and can't be changed by AI.
                  </p>
                </>
              )}

              {step === 4 && (
                <>
                  <Field label="Rollout style">
                    <Choice value={config.rollout} onChange={(v) => set("rollout", v)} options={[["canary", "Gradual (canary)"], ["full", "All at once"]]} />
                  </Field>
                  {config.rollout === "canary" && (
                    <Field label={`Start with ${config.canaryPercent}% of traffic`}>
                      <input type="range" min={1} max={50} value={config.canaryPercent} onChange={(e) => set("canaryPercent", Number(e.target.value))} className="w-full accent-primary" />
                    </Field>
                  )}
                  <Toggle label="Only continue when evaluations pass" checked={config.evalGate} onChange={(v) => set("evalGate", v)} />
                </>
              )}

              {step === 5 && (
                <dl className="divide-y divide-border rounded-sm border border-border text-sm">
                  {[
                    ["Organisation", `${config.orgName} · ${config.environment} · ${config.region}`, 0],
                    ["Provider", `${config.provider} · key "${config.keyRef}"`, 1],
                    ["Routing", `${config.gatewayName} · ${config.strategy}${config.fallback ? " + fallback" : ""} · max $${config.maxCostPerRequest}/req`, 2],
                    ["Guardrails", `${config.piiRedaction ? "PII redaction on" : "PII redaction off"} · $${config.budgetCap}/month cap`, 3],
                    ["Rollout", `${config.rollout === "canary" ? `canary ${config.canaryPercent}%` : "full"}${config.evalGate ? " · eval gate" : ""}`, 4],
                  ].map(([k, v, i]) => (
                    <div key={k as string} className="flex items-center justify-between gap-4 px-4 py-3">
                      <dt className="mono-label">{k}</dt>
                      <dd className="flex-1 text-right text-foreground">{v}</dd>
                      <button onClick={() => setStep(i as number)} className="text-xs text-primary hover:underline">
                        Edit
                      </button>
                    </div>
                  ))}
                </dl>
              )}
            </div>

            {error && <p className="mt-4 text-sm text-blocked">{error}</p>}

            <div className="mt-8 flex justify-between gap-2">
              <button onClick={back} disabled={step === 0} className="rounded-sm border border-border px-4 py-2 text-sm text-foreground disabled:opacity-40">
                Back
              </button>
              {step < STEPS.length - 1 ? (
                <button onClick={next} className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
                  Continue
                </button>
              ) : (
                <button onClick={launch} disabled={launching} className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
                  {launching ? "Saving…" : "Save setup"}
                </button>
              )}
            </div>
          </Panel>
        )}
      </div>
      )}
      <p className="mono-label mt-4 text-right">
        {saveState === "saving" ? "saving…" : saveState === "saved" ? "saved to your account" : saveState === "error" ? "couldn't save — check your connection" : ""}
      </p>
    </AppShell>
  );
}

const inputCls =
  "w-full rounded-sm border border-border bg-void px-3 py-2 text-sm text-foreground outline-none focus:border-primary";

function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="mono-label">{label}</span>
      {children}
      {help && <span className="block text-xs text-muted-foreground">{help}</span>}
    </label>
  );
}

function Choice<T extends string>({ value, onChange, options }: { value: T | ""; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([v, l]) => (
        <button
          type="button"
          key={v}
          onClick={() => onChange(v)}
          className={`rounded-sm border px-3 py-1.5 text-sm ${value === v ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm text-foreground">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-primary" />
      {label}
    </label>
  );
}
