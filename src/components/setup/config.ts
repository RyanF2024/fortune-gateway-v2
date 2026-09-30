// Setup wizard model: config shape, defaults, steps, validation and the review summary.
export type SetupConfig = {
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

export const DEFAULTS: SetupConfig = {
  orgName: "", environment: "development", region: "eu-west", provider: "", keyRef: "", gatewayName: "",
  strategy: "deterministic", fallback: true, maxCostPerRequest: "0.05", piiRedaction: true, budgetCap: "500",
  rollout: "canary", canaryPercent: 5, evalGate: true,
};

type Rule = (c: SetupConfig) => string | null;

/** Each step: label, hint, its validation rules and its line in the review summary. */
export const STEPS: { id: string; label: string; hint: string; rules: Rule[]; summary?: (c: SetupConfig) => string }[] = [
  {
    id: "org", label: "Organisation", hint: "Name your workspace and pick where it runs.",
    rules: [(c) => (c.orgName.trim().length < 2 ? "Enter an organisation name (at least 2 characters)." : null)],
    summary: (c) => `${c.orgName} · ${c.environment} · ${c.region}`,
  },
  {
    id: "provider", label: "Provider", hint: "Connect the model provider your gateway will call.",
    rules: [
      (c) => (!c.provider ? "Pick a provider." : null),
      (c) => (c.keyRef.trim().length < 3 ? "Enter a name for the stored key (the key itself is never shown here)." : null),
    ],
    summary: (c) => `${c.provider} · key "${c.keyRef}"`,
  },
  {
    id: "routing", label: "Routing", hint: "Decide how requests are routed — deterministic rules first.",
    rules: [
      (c) => (c.gatewayName.trim().length < 2 ? "Give the gateway a name (at least 2 characters)." : null),
      (c) => (!(Number(c.maxCostPerRequest) > 0) ? "Max cost per request must be greater than 0." : null),
    ],
    summary: (c) => `${c.gatewayName} · ${c.strategy}${c.fallback ? " + fallback" : ""} · max $${c.maxCostPerRequest}/req`,
  },
  {
    id: "guardrails", label: "Guardrails", hint: "Protected limits that AI can never override.",
    rules: [(c) => (!(Number(c.budgetCap) > 0) ? "Monthly budget cap must be greater than 0." : null)],
    summary: (c) => `${c.piiRedaction ? "PII redaction on" : "PII redaction off"} · $${c.budgetCap}/month cap`,
  },
  {
    id: "rollout", label: "Rollout", hint: "Choose how the deployment goes live.", rules: [],
    summary: (c) => `${c.rollout === "canary" ? `canary ${c.canaryPercent}%` : "full"}${c.evalGate ? " · eval gate" : ""}`,
  },
  { id: "review", label: "Review", hint: "Check everything, then launch.", rules: [] },
];

export const LAST_STEP = STEPS.length - 1;

export function validate(step: number, c: SetupConfig): string | null {
  for (const rule of STEPS[step]?.rules ?? []) { const e = rule(c); if (e) return e; }
  return null;
}

/** First step before `target` that fails validation, or null. */
export function firstInvalid(target: number, c: SetupConfig): { step: number; error: string } | null {
  for (let s = 0; s < target; s++) { const error = validate(s, c); if (error) return { step: s, error }; }
  return null;
}
