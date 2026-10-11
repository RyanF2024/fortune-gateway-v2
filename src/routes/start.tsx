import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { fieldCls } from "@/lib/ui-classes";
import {
  CHANGE_CLASSES, MODES, RISK_CLASSES, fitChangeToLimit, runOnboarding,
  type OnboardAgent, type OnboardChange, type OnboardLimit,
} from "@/lib/onboarding";

export const Route = createFileRoute("/start")({
  staticData: { sitemap: true },
  head: () => ({
    links: [{ rel: "canonical", href: "https://fortune-gateway-app.lovable.app/start" }],
    meta: [
      { title: "Start your organisation — FORTUNE//GATEWAY" },
      { name: "description", content: "Create your organisation, register your agents, set their limits and submit your first change request in minutes." },
      { property: "og:title", content: "Start your organisation — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Sign up, add agents and limits, and send your first change for acceptance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: StartPage,
});

const STEPS = ["Account", "Organisation", "Agents", "Limits", "First change"];
const blankAgent = (): OnboardAgent => ({ name: "", purpose: "", instructions: "" });
const defaultLimit = (): OnboardLimit => ({ maxTraffic: 25, modes: ["SHADOW", "CANARY"], permitsPerDay: 5 });

function StartPage() {
  const navigate = useNavigate();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [step, setStep] = useState(0);
  const [orgName, setOrgName] = useState("");
  const [agents, setAgents] = useState<OnboardAgent[]>([blankAgent()]);
  const [limits, setLimits] = useState<OnboardLimit[]>([defaultLimit()]);
  const [change, setChange] = useState<OnboardChange>({
    agentIndex: 0, changeClass: "PROMPT", riskClass: "LOW", mode: "SHADOW", traffic: 5, justification: "", newInstructions: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSignedIn(!!data.session); if (data.session) setStep((s) => Math.max(s, 1)); });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") { setSignedIn(!!session); if (session) setStep((s) => Math.max(s, 1)); }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const agentsValid = agents.every((a) => a.name.trim().length >= 2 && a.instructions.trim().length >= 10);
  const changeError = (() => {
    const l = limits[change.agentIndex];
    if (!l) return "Pick an agent";
    if (change.newInstructions.trim().length < 10) return "Write the new instructions (at least 10 characters)";
    if (change.justification.trim().length < 10) return "Explain why this change is needed (at least 10 characters)";
    return fitChangeToLimit(change, l);
  })();

  function setAgentCount(n: number) {
    setAgents((a) => (n > a.length ? [...a, blankAgent()] : a.slice(0, n)));
    setLimits((l) => (n > l.length ? [...l, defaultLimit()] : l.slice(0, n)));
    setChange((c) => ({ ...c, agentIndex: Math.min(c.agentIndex, n - 1) }));
  }

  async function finish() {
    setBusy(true); setError(null);
    try {
      const { requestId } = await runOnboarding(orgName, agents, limits, change);
      navigate({ to: "/app/accept/requests/$id", params: { id: requestId } });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="grid-field min-h-screen bg-void px-4 py-10">
      <div className="mx-auto w-full max-w-2xl">
        <Link to="/" className="font-mono text-xs tracking-[0.22em] text-foreground">
          FORTUNE<span className="text-runtime">//</span>GATEWAY
        </Link>
        <h1 className="mt-6 text-2xl font-semibold text-foreground">Start your organisation</h1>
        <p className="mt-1 text-sm text-muted-foreground">Five short steps: account, organisation, agents, their limits, and your first change request.</p>
        <ol className="mt-6 flex flex-wrap gap-2">
          {STEPS.map((s, i) => (
            <li key={s} className={`rounded-sm border px-2 py-1 font-mono text-[11px] ${i === step ? "border-primary text-foreground" : i < step ? "border-border text-verified" : "border-border text-muted-foreground"}`}>
              {i + 1}. {s}
            </li>
          ))}
        </ol>

        <div className="panel mt-6 p-5">
          {step === 0 && (signedIn === null ? <p className="text-sm text-muted-foreground">Loading…</p> : <AccountStep />)}

          {step === 1 && (
            <Section title="Name your organisation" hint="This becomes your workspace. You'll be its owner.">
              <Label text="organisation name"><input className={fieldCls} value={orgName} maxLength={80} onChange={(e) => setOrgName(e.target.value)} placeholder="Acme Support" /></Label>
              <Nav next={() => setStep(2)} canNext={orgName.trim().length >= 2} />
            </Section>
          )}

          {step === 2 && (
            <Section title="Add your agents" hint="An agent is one AI worker with a clear job. Start with 1–5; you can add more later.">
              {agents.map((a, i) => (
                <div key={i} className="space-y-2 rounded-sm border border-border p-3">
                  <div className="flex items-center justify-between"><span className="mono-label">agent {i + 1}</span>
                    {agents.length > 1 && <button className="mono-label hover:text-blocked" onClick={() => {
                      setAgents(agents.filter((_, j) => j !== i)); setLimits(limits.filter((_, j) => j !== i));
                      setChange((c) => ({ ...c, agentIndex: 0 }));
                    }}>remove</button>}
                  </div>
                  <input className={fieldCls} placeholder="Name, e.g. Support replier" maxLength={80} value={a.name} onChange={(e) => setAgents(agents.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
                  <input className={fieldCls} placeholder="Job, e.g. Drafts replies to customer emails" maxLength={300} value={a.purpose} onChange={(e) => setAgents(agents.map((x, j) => j === i ? { ...x, purpose: e.target.value } : x))} />
                  <textarea className={fieldCls} rows={3} placeholder="Instructions the agent follows today" maxLength={8000} value={a.instructions} onChange={(e) => setAgents(agents.map((x, j) => j === i ? { ...x, instructions: e.target.value } : x))} />
                </div>
              ))}
              {agents.length < 5 && <button className="mono-label hover:text-foreground" onClick={() => setAgentCount(agents.length + 1)}>+ add another agent</button>}
              <Nav back={() => setStep(1)} next={() => setStep(3)} canNext={agentsValid} />
            </Section>
          )}

          {step === 3 && (
            <Section title="Set each agent's limits" hint="Limits cap how far any change can go live. Changes outside them are refused automatically.">
              {agents.map((a, i) => {
                const l = limits[i]!;
                const upd = (p: Partial<OnboardLimit>) => setLimits(limits.map((x, j) => j === i ? { ...x, ...p } : x));
                return (
                  <div key={i} className="space-y-3 rounded-sm border border-border p-3">
                    <p className="text-sm font-medium text-foreground">{a.name}</p>
                    <Label text={`most traffic a change may reach: ${l.maxTraffic}%`}>
                      <input type="range" min={0} max={100} step={5} value={l.maxTraffic} onChange={(e) => upd({ maxTraffic: Number(e.target.value) })} className="w-full" />
                    </Label>
                    <div className="flex flex-wrap gap-3">
                      {MODES.map((m) => (
                        <label key={m} className="flex items-center gap-1.5 text-xs text-foreground">
                          <input type="checkbox" checked={l.modes.includes(m)} onChange={(e) => upd({ modes: e.target.checked ? [...l.modes, m] : l.modes.filter((x) => x !== m) })} />
                          {m === "SHADOW" ? "Test alongside (shadow)" : m === "CANARY" ? "Small share first (canary)" : "Everyone at once (full)"}
                        </label>
                      ))}
                    </div>
                    <Label text="go-live permits per day">
                      <input type="number" min={0} max={100} className={fieldCls} value={l.permitsPerDay} onChange={(e) => upd({ permitsPerDay: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
                    </Label>
                  </div>
                );
              })}
              <Nav back={() => setStep(2)} next={() => setStep(4)} canNext={limits.every((l) => l.modes.length > 0)} />
            </Section>
          )}

          {step === 4 && (
            <Section title="Your first change request" hint="Propose an update to one agent. It's checked against fixed rules and needs someone other than you to approve before it goes live.">
              <Label text="agent">
                <select className={fieldCls} value={change.agentIndex} onChange={(e) => setChange({ ...change, agentIndex: Number(e.target.value) })}>
                  {agents.map((a, i) => <option key={i} value={i}>{a.name}</option>)}
                </select>
              </Label>
              <div className="grid gap-3 sm:grid-cols-2">
                <Label text="kind of change">
                  <select className={fieldCls} value={change.changeClass} onChange={(e) => setChange({ ...change, changeClass: e.target.value })}>
                    {CHANGE_CLASSES.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ").toLowerCase()}</option>)}
                  </select>
                </Label>
                <Label text="risk">
                  <select className={fieldCls} value={change.riskClass} onChange={(e) => setChange({ ...change, riskClass: e.target.value })}>
                    {RISK_CLASSES.map((c) => <option key={c} value={c}>{c.toLowerCase()}</option>)}
                  </select>
                </Label>
                <Label text="how it goes live">
                  <select className={fieldCls} value={change.mode} onChange={(e) => setChange({ ...change, mode: e.target.value as OnboardChange["mode"] })}>
                    {MODES.map((m) => <option key={m} value={m}>{m.toLowerCase()}</option>)}
                  </select>
                </Label>
                <Label text={`traffic share: ${change.traffic}%`}>
                  <input type="range" min={0} max={100} step={5} value={change.traffic} onChange={(e) => setChange({ ...change, traffic: Number(e.target.value) })} className="w-full" />
                </Label>
              </div>
              <Label text="new instructions">
                <textarea className={fieldCls} rows={4} maxLength={8000} value={change.newInstructions} placeholder={agents[change.agentIndex]?.instructions} onChange={(e) => setChange({ ...change, newInstructions: e.target.value })} />
              </Label>
              <Label text="why this change">
                <textarea className={fieldCls} rows={2} maxLength={2000} value={change.justification} onChange={(e) => setChange({ ...change, justification: e.target.value })} />
              </Label>
              {changeError && <p className="text-xs text-muted-foreground">{changeError}</p>}
              {error && <p className="text-sm text-blocked">{error}</p>}
              <Nav back={() => setStep(3)} next={finish} canNext={!changeError && !busy} nextLabel={busy ? "Creating…" : "Create organisation & submit"} />
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}

function AccountStep() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [mode, setMode] = useState<"signup" | "signin">("signup");

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null);
    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg({ ok: false, text: error.message });
    } else {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/start` } });
      if (error) setMsg({ ok: false, text: error.message });
      else if (!data.session) setMsg({ ok: true, text: "Check your inbox to confirm your email — the link brings you back here." });
    }
    setBusy(false);
  }

  return (
    <Section title={mode === "signup" ? "Create your account" : "Sign in"} hint="You'll be the owner of the new organisation.">
      <form onSubmit={submit} className="space-y-3">
        <Label text="email"><input className={fieldCls} type="email" required maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} /></Label>
        <Label text="password"><input className={fieldCls} type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></Label>
        {msg && <p className={`text-sm ${msg.ok ? "text-verified" : "text-blocked"}`}>{msg.text}</p>}
        <button disabled={busy} className="w-full rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">
          {busy ? "Working…" : mode === "signup" ? "Sign up" : "Sign in"}
        </button>
      </form>
      <button onClick={() => lovable.auth.signInWithOAuth("google", { redirect_uri: `${window.location.origin}/start` })}
        className="w-full rounded-sm border border-border px-4 py-2 text-sm text-foreground hover:bg-secondary">Continue with Google</button>
      <button onClick={() => setMode(mode === "signup" ? "signin" : "signup")} className="w-full text-center text-xs text-muted-foreground hover:text-foreground">
        {mode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}
      </button>
    </Section>
  );
}

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="space-y-4">
      <div><h2 className="text-lg font-semibold text-foreground">{title}</h2><p className="text-sm text-muted-foreground">{hint}</p></div>
      {children}
    </div>
  );
}

function Label({ text, children }: { text: string; children: ReactNode }) {
  return <label className="block space-y-1"><span className="mono-label">{text}</span>{children}</label>;
}

function Nav({ back, next, canNext, nextLabel = "Continue" }: { back?: () => void; next: () => void; canNext: boolean; nextLabel?: string }) {
  return (
    <div className="flex items-center justify-between pt-2">
      {back ? <button onClick={back} className="mono-label hover:text-foreground">← back</button> : <span />}
      <button disabled={!canNext} onClick={next} className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">{nextLabel}</button>
    </div>
  );
}
