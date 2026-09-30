// Playbook configuration: stored as one snapshot per version (playbook_versions.configuration).
export type PbInputType = "text" | "long_text" | "number" | "url";
export type PbInput = { name: string; label: string; description?: string; type: PbInputType; required: boolean; default_value?: string };
export type PbStepType = "research" | "analyse" | "transform" | "generate" | "summarise" | "review";
export type PbStep = { id: string; name: string; type: PbStepType; instruction: string; model: string; enabled: boolean; role?: string };
export type PbOutput = { format: string; description?: string };
export type PbEvalType = "contains" | "not_contains" | "min_length" | "max_length" | "valid_json" | "max_cost_usd" | "max_latency_ms";
export type PbEvaluation = { name: string; type: PbEvalType; value: string; required: boolean };
export type PbConfig = { inputs: PbInput[]; steps: PbStep[]; output: PbOutput; evaluations: PbEvaluation[]; constraints?: string };

export type PbStepResult = { step_id: string; name: string; status: "COMPLETED" | "FAILED" | "SKIPPED"; ai_task_id: string | null; model: string | null; cost: number; latency_ms: number; tokens_input: number; tokens_output: number; text: string; error: string | null };

/** Step roles shape how a step is done (sent to the model as the working role). */
export const STEP_ROLES = ["Researcher", "Analyst", "Writer", "Editor", "Reviewer", "Planner"] as const;
export const ROLE_OPTIONS = ["VIEWER", "OPERATOR", "DEVELOPER", "ADMIN", "ORG_OWNER"] as const;

export const STEP_TYPES: PbStepType[] = ["research", "analyse", "transform", "generate", "summarise", "review"];
export const INPUT_TYPES: { v: PbInputType; l: string }[] = [
  { v: "text", l: "Short text" }, { v: "long_text", l: "Long text / pasted content" }, { v: "number", l: "Number" }, { v: "url", l: "Link" },
];
export const EVAL_TYPES: { v: PbEvalType; l: string; hint: string }[] = [
  { v: "contains", l: "Result contains", hint: "text" },
  { v: "not_contains", l: "Result does not contain", hint: "text" },
  { v: "min_length", l: "At least N characters", hint: "number" },
  { v: "max_length", l: "At most N characters", hint: "number" },
  { v: "valid_json", l: "Result is valid JSON", hint: "" },
  { v: "max_cost_usd", l: "Costs at most $", hint: "number" },
  { v: "max_latency_ms", l: "Takes at most N seconds", hint: "number" },
];

export const emptyConfig = (): PbConfig => ({ inputs: [], steps: [], output: { format: "" }, evaluations: [] });

export function normalizeConfig(c: unknown): PbConfig {
  const o = (c ?? {}) as Partial<PbConfig>;
  return { inputs: o.inputs ?? [], steps: o.steps ?? [], output: o.output ?? { format: "" }, evaluations: o.evaluations ?? [], ...(o.constraints ? { constraints: o.constraints } : {}) };
}

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "playbook";
export const newStepId = () => Math.random().toString(36).slice(2, 10);

/** Replace {{input_name}} with the run's input values. */
export function fillInputs(text: string, values: Record<string, string>) {
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k: string) => values[k] ?? "");
}
