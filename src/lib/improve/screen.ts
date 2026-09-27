// Deterministic candidate screening. The author of a candidate never decides whether it passes.
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type Proposal = { system_prompt: string; model_identifier: string | null; reasoning_effort: string | null; cache_enabled: boolean };
export type BaseVersion = Proposal & { tool_slugs: string[] };
export type Check = { check: string; pass: boolean; detail: string };

/** Fields Improve may change. Tools, permissions, contracts etc. are outside the allowlist. */
export const ALLOWED_FIELDS = ["system_prompt", "model_identifier", "reasoning_effort", "cache_enabled"] as const;

export function screenCandidate(p: Record<string, unknown>, base: BaseVersion, managedModels: string[]): { pass: boolean; checks: Check[] } {
  const checks: Check[] = [];
  const extra = Object.keys(p).filter((k) => !(ALLOWED_FIELDS as readonly string[]).includes(k));
  checks.push({ check: "allowlist", pass: extra.length === 0, detail: extra.length ? `Not allowed to change: ${extra.join(", ")}` : "Only prompt, model, thinking level and saved answers change" });
  const prompt = String(p["system_prompt"] ?? "");
  checks.push({ check: "prompt size", pass: prompt.length <= 20000, detail: `${prompt.length} of 20000 characters` });
  const model = (p["model_identifier"] as string | null) ?? null;
  checks.push({ check: "model registered", pass: model === null || managedModels.includes(model), detail: model ? (managedModels.includes(model) ? `${model} is an active built-in model` : `${model} is not an active built-in model in this organisation`) : "uses the tier default" });
  const effort = (p["reasoning_effort"] as string | null) ?? null;
  checks.push({ check: "thinking level", pass: effort === null || (EFFORTS as readonly string[]).includes(effort), detail: effort ?? "tier default" });
  const changed = prompt !== base.system_prompt || model !== base.model_identifier || effort !== base.reasoning_effort || Boolean(p["cache_enabled"]) !== base.cache_enabled;
  checks.push({ check: "actually changes something", pass: changed, detail: changed ? "differs from the base version" : "identical to the base version" });
  return { pass: checks.every((c) => c.pass), checks };
}

/** Deterministic template candidates derived from a diagnosis rule. */
export function templatesFor(rule: string | null, base: BaseVersion, cheapest: string | null): { title: string; rationale: string; proposal: Proposal }[] {
  const b: Proposal = { system_prompt: base.system_prompt, model_identifier: base.model_identifier, reasoning_effort: base.reasoning_effort, cache_enabled: base.cache_enabled };
  const out: { title: string; rationale: string; proposal: Proposal }[] = [];
  const lower = (e: string | null) => { const i = EFFORTS.indexOf((e ?? "low") as any); return i > 0 ? EFFORTS[i - 1]! : null; };
  if (!rule || rule === "HIGH_COST_PER_SUCCESS" || rule === "SLOW_RESPONSES") {
    const l = lower(base.reasoning_effort); if (l) out.push({ title: `Lower thinking level to ${l}`, rationale: "Higher thinking levels add output tokens and time.", proposal: { ...b, reasoning_effort: l } });
    if (cheapest && cheapest !== base.model_identifier) out.push({ title: `Switch model to ${cheapest}`, rationale: "Cheapest active built-in model; check that quality holds.", proposal: { ...b, model_identifier: cheapest } });
  }
  if (!base.cache_enabled) out.push({ title: "Turn on saved answers", rationale: "Identical repeat requests are served for $0.", proposal: { ...b, cache_enabled: true } });
  if ((!rule || rule === "EXCESS_CONTEXT") && base.system_prompt.length > 2000) out.push({ title: "Trim instruction prompt to its first half", rationale: "Long instruction prompts are paid for on every run.", proposal: { ...b, system_prompt: base.system_prompt.slice(0, Math.ceil(base.system_prompt.length / 2)) } });
  return out;
}

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g) ?? []);
/** Word-overlap agreement (0–1) between two answers — a cheap rule check, not a quality judge. */
export function agreement(a: string, b: string) {
  const A = words(a), B = words(b); if (!A.size && !B.size) return 1;
  let i = 0; for (const w of A) if (B.has(w)) i++;
  return i / (A.size + B.size - i);
}
