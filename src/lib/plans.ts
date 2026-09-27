// Plan catalogue shown in the UI. Mirrors public.billing_plans (codes + prices);
// no live charges — Stripe price ids get attached to billing_plans later.
export type PlanCode = "FOUNDER" | "FREE" | "BUILD" | "PRO" | "ASSURE" | "ENTERPRISE";

export type Plan = {
  code: PlanCode;
  name: string;
  price: string;
  cadence: string;
  line: string;
  features: string[];
  cta: string;
  public: boolean;
};

export const PLANS: Plan[] = [
  { code: "FOUNDER", name: "Founder", price: "$0", cadence: "internal", line: "Internal FORTUNE use. Real provider costs still recorded.", features: ["All capability", "$0 platform fee", "Provider costs tracked internally"], cta: "Internal only", public: false },
  { code: "FREE", name: "Free", price: "$0", cadence: "per month", line: "Experiment with one gateway and your own keys.", features: ["1 gateway", "BYOK providers", "7-day trace retention", "Community support"], cta: "Start with Free", public: true },
  { code: "BUILD", name: "Build", price: "$49", cadence: "per month", line: "Ship a first production AI feature.", features: ["3 gateways", "Routing + fallback", "30-day retention", "Cost tracking"], cta: "Choose Build", public: true },
  { code: "PRO", name: "Pro", price: "$149", cadence: "per month", line: "Run AI and agents in production with control.", features: ["Unlimited gateways", "Agent registry + contracts", "Improvement loop", "90-day retention"], cta: "Choose Pro", public: true },
  { code: "ASSURE", name: "Assure", price: "$499", cadence: "per month", line: "Prove safety and quality before every release.", features: ["Everything in Pro", "Assurance runs + eval gates", "Tool governance", "1-year retention"], cta: "Choose Assure", public: true },
  { code: "ENTERPRISE", name: "Enterprise", price: "Custom", cadence: "annual", line: "AI infrastructure across teams and regions.", features: ["SSO + custom roles", "Dedicated regions", "Custom retention", "Named support"], cta: "Talk to us", public: true },
];

export const planByCode = (code: string | null | undefined) =>
  PLANS.find((p) => p.code === (code ?? "").toUpperCase()) ?? PLANS[1]!;

export const BUILDING = ["Experimenting", "Production AI", "Agentic systems", "Enterprise AI infrastructure"] as const;
export const PRIORITIES = [
  "Reduce AI costs", "Improve quality", "Route models", "Observe agents",
  "Improve prompts/context", "Govern tools", "Test AI safety", "Prepare for production",
] as const;
export const PAY_MODES = ["BYOK", "Gateway-managed"] as const;

/** Deterministic plan suggestion — no model involved. */
export function suggestPlan(building: string | null, priorities: string[]): PlanCode {
  if (building === "Enterprise AI infrastructure") return "ENTERPRISE";
  if (priorities.includes("Test AI safety") || priorities.includes("Govern tools")) return "ASSURE";
  if (building === "Agentic systems" || priorities.includes("Observe agents") || priorities.includes("Improve prompts/context")) return "PRO";
  if (building === "Production AI" || priorities.includes("Prepare for production") || priorities.includes("Route models")) return "BUILD";
  return "FREE";
}
