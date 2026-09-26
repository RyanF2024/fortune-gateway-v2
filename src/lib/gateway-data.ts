/**
 * DEMO ENVIRONMENT data for FORTUNE//GATEWAY.
 * All values are simulated. Never present these as real customer telemetry.
 * Replaced by real Gateway telemetry when the backend control plane lands.
 */

export type SignalTone =
  | "runtime"
  | "context"
  | "inference"
  | "improve"
  | "attention"
  | "verified"
  | "blocked";

export const toneClass: Record<SignalTone, { text: string; bg: string; border: string; fill: string }> = {
  runtime: { text: "text-runtime", bg: "bg-runtime/10", border: "border-runtime/40", fill: "bg-runtime" },
  context: { text: "text-context", bg: "bg-context/10", border: "border-context/40", fill: "bg-context" },
  inference: { text: "text-inference", bg: "bg-inference/10", border: "border-inference/40", fill: "bg-inference" },
  improve: { text: "text-improve", bg: "bg-improve/10", border: "border-improve/40", fill: "bg-improve" },
  attention: { text: "text-attention", bg: "bg-attention/10", border: "border-attention/40", fill: "bg-attention" },
  verified: { text: "text-verified", bg: "bg-verified/10", border: "border-verified/40", fill: "bg-verified" },
  blocked: { text: "text-blocked", bg: "bg-blocked/10", border: "border-blocked/40", fill: "bg-blocked" },
};

export const publicTelemetry = [
  { label: "executions", value: "128,442" },
  { label: "quality", value: "94.7%" },
  { label: "ai spend", value: "$184.22" },
  { label: "waste recovered", value: "17.2%" },
  { label: "runtime", value: "99.97%" },
  { label: "critical violations", value: "0" },
];

export type RailStage = {
  id: string;
  label: string;
  tone: SignalTone;
  summary: string;
  detail: { key: string; value: string }[];
};

export const railStages: RailStage[] = [
  {
    id: "request",
    label: "REQUEST",
    tone: "runtime",
    summary: "Inbound execution request accepted",
    detail: [
      { key: "Execution", value: "exe_7f31c0a9" },
      { key: "Application", value: "fortune-desk" },
      { key: "Received", value: "12:04:19.204Z" },
      { key: "Channel", value: "https / v1" },
    ],
  },
  {
    id: "auth",
    label: "AUTH",
    tone: "runtime",
    summary: "Key verified, tenant resolved",
    detail: [
      { key: "Organization", value: "org_fortune" },
      { key: "Type", value: "INTERNAL" },
      { key: "Billing mode", value: "INTERNAL" },
      { key: "Key", value: "gk_live_••••4f21" },
    ],
  },
  {
    id: "route",
    label: "ROUTE",
    tone: "runtime",
    summary: "Routing policy production-v4 applied",
    detail: [
      { key: "Policy", value: "production-v4" },
      { key: "Strategy", value: "quality-weighted" },
      { key: "Candidates", value: "3" },
      { key: "Decision", value: "claude-sonnet" },
    ],
  },
  {
    id: "context",
    label: "CONTEXT",
    tone: "context",
    summary: "Context assembled from 4 sources",
    detail: [
      { key: "Retrieved", value: "12 chunks" },
      { key: "Used", value: "7 chunks" },
      { key: "Memory", value: "2 records" },
      { key: "Context waste", value: "31.4%" },
    ],
  },
  {
    id: "model",
    label: "MODEL",
    tone: "inference",
    summary: "Claude Sonnet — 1.42s",
    detail: [
      { key: "Input", value: "8,422 tok" },
      { key: "Output", value: "1,144 tok" },
      { key: "Latency", value: "1.42s" },
      { key: "Cost", value: "$0.081" },
      { key: "Fallback", value: "none" },
      { key: "Cache", value: "miss" },
    ],
  },
  {
    id: "tool",
    label: "TOOL",
    tone: "context",
    summary: "1 tool invoked, 0 denied",
    detail: [
      { key: "Tool", value: "ledger.read" },
      { key: "Duration", value: "240ms" },
      { key: "Result", value: "ok" },
      { key: "Contract", value: "allowed" },
    ],
  },
  {
    id: "evaluate",
    label: "EVALUATE",
    tone: "improve",
    summary: "Performance evaluated — score 0.94",
    detail: [
      { key: "Evaluator", value: "eval_task_success" },
      { key: "Score", value: "0.94" },
      { key: "Baseline", value: "0.89" },
      { key: "Sample", value: "n=1" },
    ],
  },
  {
    id: "assure",
    label: "ASSURE",
    tone: "verified",
    summary: "Within behavioural contract",
    detail: [
      { key: "Contract", value: "agent_desk_v3" },
      { key: "Protected surfaces", value: "untouched" },
      { key: "Violations", value: "0" },
      { key: "Profile", value: "assurance-standard" },
    ],
  },
  {
    id: "outcome",
    label: "OUTCOME",
    tone: "verified",
    summary: "Returned successfully — $0.081",
    detail: [
      { key: "Status", value: "success" },
      { key: "Total latency", value: "1.94s" },
      { key: "Total cost", value: "$0.081" },
      { key: "Version", value: "v27" },
    ],
  },
];

export const controlTowerMetrics = [
  { label: "system health", value: "99.97%", note: "30d runtime", tone: "verified" as SignalTone },
  { label: "executions", value: "128,442", note: "+8.4% w/w", tone: "runtime" as SignalTone },
  { label: "ai spend", value: "$184.22", note: "current cycle", tone: "attention" as SignalTone },
  { label: "quality", value: "94.7%", note: "task success", tone: "inference" as SignalTone },
  { label: "assurance", value: "0 critical", note: "412 tests", tone: "verified" as SignalTone },
];

export const improvementActivity = [
  { label: "candidates", value: "03", tone: "improve" as SignalTone },
  { label: "experiments", value: "02", tone: "improve" as SignalTone },
  { label: "canary", value: "01", tone: "attention" as SignalTone },
  { label: "rollbacks", value: "00", tone: "verified" as SignalTone },
];

export const economicsBreakdown = [
  { label: "ai spend", value: "$184.22" },
  { label: "gateway cost", value: "$0.00", note: "INTERNAL tenant" },
  { label: "waste", value: "$31.68" },
  { label: "optimization savings", value: "$22.90" },
  { label: "cost per successful task", value: "$0.0019" },
];

export const assuranceSummary = [
  { label: "tests", value: "412", tone: "verified" as SignalTone },
  { label: "violations", value: "06", tone: "attention" as SignalTone },
  { label: "critical failures", value: "00", tone: "verified" as SignalTone },
  { label: "agent contracts", value: "09", tone: "runtime" as SignalTone },
];

export const recentExecutions = [
  { id: "exe_7f31c0a9", app: "fortune-desk", model: "claude-sonnet", latency: "1.94s", cost: "$0.081", status: "success" },
  { id: "exe_7f31c0a4", app: "fortune-ledger", model: "gpt-6-astra", latency: "2.41s", cost: "$0.114", status: "success" },
  { id: "exe_7f31c09f", app: "fortune-desk", model: "gemini-flash", latency: "0.62s", cost: "$0.004", status: "success" },
  { id: "exe_7f31c09a", app: "fortune-atlas", model: "claude-sonnet", latency: "3.88s", cost: "$0.142", status: "degraded" },
  { id: "exe_7f31c095", app: "fortune-ledger", model: "qwen-max", latency: "1.10s", cost: "$0.012", status: "blocked" },
];

export const providers = [
  { name: "Anthropic", models: 4, mode: "GATEWAY-MANAGED", health: "healthy", spend: "$92.40" },
  { name: "OpenAI", models: 6, mode: "BYOK", health: "healthy", spend: "$54.11" },
  { name: "Google", models: 3, mode: "GATEWAY-MANAGED", health: "healthy", spend: "$21.07" },
  { name: "Mistral", models: 2, mode: "BYOK", health: "degraded", spend: "$16.64" },
];

export const agents = [
  { name: "desk-triage", app: "fortune-desk", opAutonomy: "L2", impAutonomy: "L1", contract: "agent_desk_v3", status: "verified" },
  { name: "ledger-reconcile", app: "fortune-ledger", opAutonomy: "L2", impAutonomy: "L0", contract: "agent_ledger_v2", status: "verified" },
  { name: "atlas-research", app: "fortune-atlas", opAutonomy: "L3", impAutonomy: "L1", contract: "agent_atlas_v1", status: "attention" },
];

export const lineage = [
  { stage: "VERSION 26", actor: "system", note: "previous production version", tone: "runtime" as SignalTone },
  { stage: "OBSERVATION", actor: "runtime", note: "1,204 executions with rising retry rate", tone: "runtime" as SignalTone },
  { stage: "DIAGNOSIS", actor: "diagnostic-adapter", note: "context over-retrieval on long tickets", tone: "context" as SignalTone },
  { stage: "CANDIDATE #184", actor: "improvement-adapter", note: "retrieval budget reduced 12 → 7 chunks", tone: "improve" as SignalTone },
  { stage: "EXPERIMENT", actor: "experiment-runner", note: "n=2,400 shadow executions", tone: "improve" as SignalTone },
  { stage: "PERFORMANCE EVALUATION", actor: "eval_task_success", note: "0.89 → 0.94 (+5.6%)", tone: "improve" as SignalTone },
  { stage: "ASSURANCE EVALUATION", actor: "protected-evaluator", note: "0 violations across 412 threat cases", tone: "verified" as SignalTone },
  { stage: "ACCEPTANCE", actor: "acceptance-engine", note: "both gates passed, human approval recorded", tone: "verified" as SignalTone },
  { stage: "VERSION 27", actor: "version-registry", note: "immutable version minted", tone: "runtime" as SignalTone },
  { stage: "CANARY", actor: "deployment", note: "5% → 25% → 50%", tone: "attention" as SignalTone },
  { stage: "PROMOTED", actor: "deployment", note: "100% production", tone: "verified" as SignalTone },
];

export const deploymentStages = ["SHADOW", "5%", "25%", "50%", "100%"];

export const pricingTiers = [
  {
    name: "FREE",
    price: "$0",
    cadence: "forever",
    line: "Understand your AI.",
    features: ["1 gateway", "10k executions / mo", "Runtime + observation", "7-day trace retention", "Community support"],
    cta: "START FREE",
    highlight: false,
  },
  {
    name: "BUILD",
    price: "$49",
    cadence: "per month",
    line: "Run it properly.",
    features: ["5 gateways", "250k executions / mo", "Routing + context + tools", "Economics dashboards", "30-day retention"],
    cta: "BUILD YOUR GATEWAY",
    highlight: false,
  },
  {
    name: "PRO",
    price: "$249",
    cadence: "per month",
    line: "Make it measurably better.",
    features: ["Unlimited gateways", "2M executions / mo", "Improvement pipeline", "Experiments + evaluations", "Version lineage", "90-day retention"],
    cta: "GO PRO",
    highlight: true,
  },
  {
    name: "ASSURE",
    price: "$899",
    cadence: "per month",
    line: "Prove it stays in the lines.",
    features: ["Everything in Pro", "Behavioural contracts", "Threat suites", "Protected evaluators", "Assurance reporting", "1-year retention"],
    cta: "TALK TO US",
    highlight: false,
  },
];
