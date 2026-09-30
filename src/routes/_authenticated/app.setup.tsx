import { createFileRoute, Link } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";
import { useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel } from "@/components/gateway/primitives";
import { DEFAULTS, LAST_STEP, STEPS, firstInvalid, validate, type SetupConfig } from "@/components/setup/config";
import { StepForm } from "@/components/setup/StepForm";
import { launchSetup } from "@/components/setup/launch";
import { useSetupProgress, type SaveState } from "@/components/setup/useSetupProgress";

export const Route = createFileRoute("/_authenticated/app/setup")({
  staticData: { sitemap: false },
  head: () => ({
    meta: pageMeta({ title: "Setup wizard — FORTUNE//GATEWAY", description: "Walk through your gateway deployment step by step: organisation, provider, routing, guardrails and rollout.", ogDescription: "Step-by-step deployment setup for your AI gateway." }),
  }),
  component: SetupWizard,
});

const SAVE_LABEL: Record<SaveState, string> = { idle: "", saving: "saving…", saved: "saved to your account", error: "couldn't save — check your connection" };
const btnPrimary = "rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground";
const btnOutline = "rounded-sm border border-border px-4 py-2 text-sm";

function SetupWizard() {
  const { config, step, launched, userId, loaded, saveState, update } = useSetupProgress();
  const [error, setError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);

  const set = <K extends keyof SetupConfig>(k: K, v: SetupConfig[K]) => { update((p) => ({ ...p, config: { ...p.config, [k]: v } })); setError(null); };
  const setStep = (s: number) => update((p) => ({ ...p, step: s }));
  const goTo = (i: number) => {
    const bad = firstInvalid(i, config);
    setError(bad?.error ?? null);
    setStep(bad?.step ?? i);
  };
  const next = () => {
    const err = validate(step, config);
    if (err) return setError(err);
    setStep(Math.min(step + 1, LAST_STEP));
  };
  const back = () => { setError(null); setStep(Math.max(step - 1, 0)); };
  const launch = async () => {
    if (!userId) return setError("You need to be signed in.");
    setLaunching(true); setError(null);
    try { await launchSetup(userId, config); update((p) => ({ ...p, launched: true })); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't save your setup. Please try again."); }
    finally { setLaunching(false); }
  };
  const reset = () => { update(() => ({ config: DEFAULTS, step: 0, launched: false })); setError(null); };
  const current = STEPS[step] ?? STEPS[0]!;

  return (
    <AppShell title="Setup wizard" subtitle="Walk through your deployment step by step. Progress is saved to your account automatically.">
      {!loaded ? <p className="mono-label">loading your progress…</p> : (
        <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
          <StepNav step={step} launched={launched} goTo={goTo} />
          {launched ? (
            <Panel>
              <p className="mono-label mb-2">setup saved</p>
              <h2 className="font-display text-2xl text-foreground">{config.orgName} is ready to go</h2>
              <p className="mt-2 text-sm text-muted-foreground">The organisation, provider and gateway "{config.gatewayName}" are saved to your account. Deploy them from the Deployment wizard.</p>
              <div className="mt-6 flex flex-wrap gap-2">
                <Link to="/app/deploy" className={btnPrimary}>Open Deployment wizard</Link>
                <Link to="/app/troubleshoot" className={`${btnOutline} text-foreground`}>Something wrong? Troubleshoot</Link>
                <button onClick={reset} className={`${btnOutline} text-muted-foreground`}>Start a new setup</button>
              </div>
            </Panel>
          ) : (
            <Panel>
              <p className="mono-label">step {step + 1} of {STEPS.length}</p>
              <h2 className="mt-1 font-display text-2xl text-foreground">{current.label}</h2>
              <p className="mb-6 text-sm text-muted-foreground">{current.hint}</p>
              <div className="space-y-5"><StepForm step={step} config={config} set={set} goTo={goTo} /></div>
              {error && <p className="mt-4 text-sm text-blocked">{error}</p>}
              <div className="mt-8 flex justify-between gap-2">
                <button onClick={back} disabled={step === 0} className={`${btnOutline} text-foreground disabled:opacity-40`}>Back</button>
                {step < LAST_STEP
                  ? <button onClick={next} className={btnPrimary}>Continue</button>
                  : <button onClick={launch} disabled={launching} className={btnPrimary}>{launching ? "Saving…" : "Save setup"}</button>}
              </div>
            </Panel>
          )}
        </div>
      )}
      <p className="mono-label mt-4 text-right">{SAVE_LABEL[saveState]}</p>
    </AppShell>
  );
}

function StepNav({ step, launched, goTo }: { step: number; launched: boolean; goTo: (i: number) => void }) {
  return (
    <nav aria-label="Setup steps">
      <ol className="space-y-1">
        {STEPS.map((s, i) => {
          const done = i < step || launched;
          const active = i === step && !launched;
          return (
            <li key={s.id}>
              <button onClick={() => !launched && goTo(i)} className={`flex w-full items-center gap-3 rounded-sm border px-3 py-2 text-left text-sm transition-colors ${active ? "border-primary bg-primary/10 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-xs ${done ? "border-primary bg-primary text-primary-foreground" : active ? "border-primary text-primary" : "border-border"}`}>{done ? "✓" : i + 1}</span>
                {s.label}
              </button>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 h-1 w-full overflow-hidden rounded-full bg-border">
        <div className="h-full bg-primary transition-all" style={{ width: `${launched ? 100 : (step / LAST_STEP) * 100}%` }} />
      </div>
    </nav>
  );
}
