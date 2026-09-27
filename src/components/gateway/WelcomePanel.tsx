import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Panel } from "./primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast } from "@/lib/org-queries";
import { BUILDING, PRIORITIES } from "@/lib/plans";
import { btnGhost, btnPrimary, useCurrentOrg } from "@/lib/registry";

const COMPLEXITY = ["Single model call", "Multi-step workflows", "Autonomous agents"] as const;

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={`rounded-sm border px-3 py-1.5 text-xs ${on ? "border-runtime bg-runtime/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>
      {children}
    </button>
  );
}

export function WelcomePanel() {
  const qc = useQueryClient();
  const { orgId, role, org } = useCurrentOrg();
  const [intent, setIntent] = useState<string | null>(null);
  const [prios, setPrios] = useState<string[]>([]);
  const [complexity, setComplexity] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const profile = useQuery({
    queryKey: ["profile", "onboarding"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data } = await supabase.from("profiles").select("id, onboarding_completed").eq("id", u.user.id).maybeSingle();
      return { uid: u.user.id, email: u.user.email ?? null, completed: data?.onboarding_completed ?? false, exists: !!data };
    },
  });
  const progress = useQuery({
    queryKey: ["onboarding-progress", orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const [a, p, g] = await Promise.all([
        supabase.from("applications").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
        supabase.from("providers").select("id", { count: "exact", head: true }).eq("organisation_id", orgId).eq("status", "CONFIGURED"),
        supabase.from("agents").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
      ]);
      return { apps: a.count ?? 0, providers: p.count ?? 0, agents: g.count ?? 0 };
    },
  });

  async function finish() {
    if (!profile.data) return;
    setBusy(true);
    const row = {
      id: profile.data.uid, email: profile.data.email, onboarding_completed: true, onboarding_step: 3,
      onboarding_intent: intent, onboarding_priorities: prios, onboarding_complexity: complexity,
    };
    const { error } = await supabase.from("profiles").upsert(row);
    setBusy(false);
    if (error) return setMsg(error.message);
    qc.invalidateQueries({ queryKey: ["profile"] });
  }

  async function seed() {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.rpc("seed_sample_data", { _org: orgId });
    setBusy(false);
    setMsg(error ? error.message : "Sample application, agent, provider and model added — all marked \"Sample\".");
    qc.invalidateQueries();
  }

  if (profile.isLoading || !profile.data) return null;

  if (!profile.data.completed) {
    return (
      <Panel title="Welcome to Gateway" className="mb-6">
        <p className="text-sm text-muted-foreground">Three quick questions so we can point you in the right direction. You can skip them.</p>
        <div className="mt-4 space-y-4">
          <div><div className="mono-label mb-2">what are you building?</div>
            <div className="flex flex-wrap gap-2">{BUILDING.map((b) => <Chip key={b} on={intent === b} onClick={() => setIntent(b)}>{b}</Chip>)}</div></div>
          <div><div className="mono-label mb-2">what matters most?</div>
            <div className="flex flex-wrap gap-2">{PRIORITIES.map((p) => <Chip key={p} on={prios.includes(p)} onClick={() => setPrios((c) => c.includes(p) ? c.filter((x) => x !== p) : [...c, p])}>{p}</Chip>)}</div></div>
          <div><div className="mono-label mb-2">how complex is it?</div>
            <div className="flex flex-wrap gap-2">{COMPLEXITY.map((c) => <Chip key={c} on={complexity === c} onClick={() => setComplexity(c)}>{c}</Chip>)}</div></div>
        </div>
        <div className="mt-5 flex gap-2">
          <button disabled={busy} onClick={finish} className={btnPrimary}>Continue</button>
          <button disabled={busy} onClick={finish} className={btnGhost}>Skip</button>
        </div>
        {msg && <p className="mt-2 text-sm text-blocked">{msg}</p>}
      </Panel>
    );
  }

  const p = progress.data;
  if (!orgId || !p) return null;
  if (p.apps && p.providers && p.agents) return null;
  const steps: { label: string; done: boolean; to?: "/app/applications" | "/app/providers" | "/app/agents"; note?: string }[] = [
    { label: "Create application", done: p.apps > 0, to: "/app/applications" },
    { label: "Configure provider", done: p.providers > 0, to: "/app/providers" },
    { label: "Create your first agent", done: p.agents > 0, to: "/app/agents" },
    { label: "Create routing policy", done: false, note: "Coming in Runtime Phase" },
    { label: "Run first request", done: false, note: "Coming in Runtime Phase" },
    { label: "Configure assurance", done: false, note: "Coming in Assure Phase" },
  ];
  const nextIdx = steps.findIndex((s) => !s.done && !s.note);

  return (
    <Panel title="Welcome to Gateway" className="mb-6">
      <p className="text-sm text-muted-foreground">Your control fabric is ready{org ? ` for ${org.name}` : ""}.</p>
      <div className="mono-label mt-4 mb-2">next actions</div>
      <ul className="space-y-1.5">
        {steps.map((s, i) => (
          <li key={s.label} className="flex items-baseline gap-3 font-mono text-xs">
            <span className={s.done ? "text-verified" : i === nextIdx ? "text-runtime" : "text-muted-foreground"}>{s.done ? "✓" : i === nextIdx ? "→" : "○"}</span>
            {s.to && !s.done ? <Link to={s.to} className="hover:text-runtime">{s.label}</Link> : <span className={s.note ? "text-muted-foreground" : ""}>{s.label}</span>}
            {s.note && <span className="text-[10px] text-muted-foreground">{s.note}</span>}
          </li>
        ))}
      </ul>
      {atLeast(role, "DEVELOPER") && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button disabled={busy} onClick={seed} className={btnGhost}>Add sample data</button>
          <span className="text-xs text-muted-foreground">Adds one example of each, clearly labelled "Sample". Archive them any time.</span>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-muted-foreground">{msg}</p>}
    </Panel>
  );
}
