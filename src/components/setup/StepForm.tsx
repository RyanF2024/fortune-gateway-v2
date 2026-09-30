import { STEPS, type SetupConfig } from "./config";
import { Choice, Field, Toggle, setupInputCls as inputCls } from "./fields";

type Props = { step: number; config: SetupConfig; set: <K extends keyof SetupConfig>(k: K, v: SetupConfig[K]) => void; goTo: (i: number) => void };

/** The form for one wizard step. */
export function StepForm({ step, config: c, set, goTo }: Props) {
  switch (STEPS[step]?.id) {
    case "org":
      return (
        <>
          <Field label="Organisation name"><input className={inputCls} value={c.orgName} onChange={(e) => set("orgName", e.target.value)} placeholder="Acme Inc." /></Field>
          <Field label="Environment"><Choice value={c.environment} onChange={(v) => set("environment", v)} options={[["development", "Development"], ["staging", "Staging"], ["production", "Production"]]} /></Field>
          <Field label="Region">
            <select className={inputCls} value={c.region} onChange={(e) => set("region", e.target.value)}>
              <option value="eu-west">EU West</option>
              <option value="us-east">US East</option>
              <option value="af-south">Africa South</option>
              <option value="ap-southeast">Asia Pacific</option>
            </select>
          </Field>
        </>
      );
    case "provider":
      return (
        <>
          <Field label="Provider"><Choice value={c.provider} onChange={(v) => set("provider", v)} options={[["openai", "OpenAI"], ["anthropic", "Anthropic"], ["google", "Google"], ["self-hosted", "Self-hosted"]]} /></Field>
          <Field label="Stored key name" help="A label for the key kept in your secure vault — never paste the key itself here.">
            <input className={inputCls} value={c.keyRef} onChange={(e) => set("keyRef", e.target.value)} placeholder="PROVIDER_API_KEY" />
          </Field>
        </>
      );
    case "routing":
      return (
        <>
          <Field label="Gateway name"><input className={inputCls} value={c.gatewayName} onChange={(e) => set("gatewayName", e.target.value)} placeholder="primary-gateway" /></Field>
          <Field label="Routing strategy"><Choice value={c.strategy} onChange={(v) => set("strategy", v)} options={[["deterministic", "Deterministic rules"], ["cost", "Lowest cost"], ["latency", "Lowest latency"]]} /></Field>
          <Toggle label="Fall back to a backup provider if the primary fails" checked={c.fallback} onChange={(v) => set("fallback", v)} />
          <Field label="Max cost per request (USD)"><input className={inputCls} type="number" step="0.01" min="0" value={c.maxCostPerRequest} onChange={(e) => set("maxCostPerRequest", e.target.value)} /></Field>
        </>
      );
    case "guardrails":
      return (
        <>
          <Toggle label="Redact personal information before it reaches the model" checked={c.piiRedaction} onChange={(v) => set("piiRedaction", v)} />
          <Field label="Monthly budget cap (USD)" help="Hard stop — enforced by rules, never by AI.">
            <input className={inputCls} type="number" min="0" value={c.budgetCap} onChange={(e) => set("budgetCap", e.target.value)} />
          </Field>
          <p className="rounded-sm border border-border p-3 text-xs text-muted-foreground">Permissions, billing, tenant isolation and audit logs are always protected and can't be changed by AI.</p>
        </>
      );
    case "rollout":
      return (
        <>
          <Field label="Rollout style"><Choice value={c.rollout} onChange={(v) => set("rollout", v)} options={[["canary", "Gradual (canary)"], ["full", "All at once"]]} /></Field>
          {c.rollout === "canary" && (
            <Field label={`Start with ${c.canaryPercent}% of traffic`}>
              <input type="range" min={1} max={50} value={c.canaryPercent} onChange={(e) => set("canaryPercent", Number(e.target.value))} className="w-full accent-primary" />
            </Field>
          )}
          <Toggle label="Only continue when evaluations pass" checked={c.evalGate} onChange={(v) => set("evalGate", v)} />
        </>
      );
    default:
      return (
        <dl className="divide-y divide-border rounded-sm border border-border text-sm">
          {STEPS.map((s, i) => s.summary && (
            <div key={s.id} className="flex items-center justify-between gap-4 px-4 py-3">
              <dt className="mono-label">{s.label}</dt>
              <dd className="flex-1 text-right text-foreground">{s.summary(c)}</dd>
              <button onClick={() => goTo(i)} className="text-xs text-primary hover:underline">Edit</button>
            </div>
          ))}
        </dl>
      );
  }
}
