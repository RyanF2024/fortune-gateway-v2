import { z } from "zod";
import { evaluateExecutionStrategy } from "./evaluate";
import { normalizeCapabilities } from "./capabilities";
import type { CandidateTarget, PolicyConstraints } from "./types";
import { hybridSafetySchema } from "./hybrid-safety";

export const MODES = ["MANAGED_ONLY", "LOCAL_PREFERRED", "LOCAL_ONLY", "EXPLICIT_TARGET"] as const;
export const policySchema = z.object({
  id: z.string().uuid(), organization_id: z.string().uuid(), application_id: z.string().uuid().nullable(), agent_id: z.string().uuid().nullable(),
  mode: z.enum(MODES), allowed_target_ids: z.array(z.string().uuid()).min(1), explicit_target_id: z.string().uuid().nullable(),
  allow_managed_fallback: z.boolean(), version: z.number().int().positive(), active: z.boolean(),
  max_output_tokens: z.number().int().min(1).max(4096), max_task_cost_usd: z.coerce.number().nonnegative().nullable(),
  hybrid_safety: hybridSafetySchema.nullable().optional(),
  constraints: z.object({ privacyClass: z.string().min(1), residencyRegion: z.string().min(1), sovereigntyClass: z.string().optional(), maxLatencyMs: z.number().positive().optional(), maxCostPer1MInputUsd: z.number().nonnegative().optional(), maxHealthAgeSeconds: z.number().int().min(10).max(300).default(60) }).strict(),
}).refine(p => (p.mode === "EXPLICIT_TARGET") === !!p.explicit_target_id && (!p.explicit_target_id || p.allowed_target_ids.includes(p.explicit_target_id)) && !(p.mode === "LOCAL_ONLY" && p.allow_managed_fallback), "Contradictory execution policy")
  .refine(p => !p.hybrid_safety || (p.max_task_cost_usd !== null && !p.allow_managed_fallback && p.hybrid_safety.data_target_ids.every(id => p.allowed_target_ids.includes(id)) && !(p.mode === "LOCAL_ONLY" && p.hybrid_safety.allow_external_transfer)), "Invalid hybrid destination or spending authority");
export type ExecutionPolicy = z.infer<typeof policySchema>;
export type DispatchScope = { org: string; app: string; agent: string | null };
export class FabricBlocked extends Error {
  constructor(readonly code: string, readonly status = 403) { super(code.replaceAll("_", " ").toLowerCase()); }
}
export function resolveExecutionPolicy(rows: unknown[], scope: DispatchScope): ExecutionPolicy | null {
  const scoped = rows.filter((v): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v))
    .filter(p => p["organization_id"] === scope.org && p["active"] === true && (p["application_id"] === null || p["application_id"] === scope.app) && (p["agent_id"] === null || p["agent_id"] === scope.agent));
  if (!scoped.length) return null;
  const rank = (p: Record<string, unknown>) => p["agent_id"] ? 2 : p["application_id"] ? 1 : 0;
  scoped.sort((a,b) => rank(b)-rank(a));
  const first = scoped[0];
  if (!first) return null;
  if (scoped[1] && rank(first) === rank(scoped[1])) throw new FabricBlocked("POLICY_AMBIGUOUS");
  const parsed = policySchema.safeParse(scoped[0]);
  if (!parsed.success) throw new FabricBlocked("POLICY_INVALID");
  return parsed.data;
}
export function rolloutEnabled(env: Record<string, string | undefined>, scope: DispatchScope): boolean {
  if (env["EXECUTION_FABRIC_DISPATCH"] !== "true") return false;
  try {
    const entries: unknown = JSON.parse(env["EXECUTION_FABRIC_ALLOWLIST"] ?? "[]");
    return Array.isArray(entries) && entries.some(e => e && typeof e === "object" && e.org === scope.org && e.app === scope.app && e.agent === scope.agent);
  } catch { return false; }
}
/** Uses the shadow evaluator for hard filtering/ranking; never changes its no-dispatch contract. */
export function selectDispatchTargets(policy: ExecutionPolicy, targets: CandidateTarget[], required: string[], tokens: number) {
  const normalized = normalizeCapabilities(required);
  if (normalized.unknown.length) throw new FabricBlocked("CAPABILITY_UNKNOWN",422);
  const d = evaluateExecutionStrategy({ candidates: targets, requiredCapabilities: required, context: { estimatedInputTokens: tokens }, policy: policy.constraints as PolicyConstraints });
  const eligible = d.candidates.filter(e => e.eligible && e.checks.context === "PASS" && !e.unverifiedCapabilities.length && policy.allowed_target_ids.includes(e.targetId));
  const ordered = eligible.sort((a,b) => (a.rank ?? Infinity)-(b.rank ?? Infinity)).flatMap(e => targets.filter(t => t.id === e.targetId));
  const local = ordered.filter(t => t.kind === "NODE"), managed = ordered.filter(t => t.kind === "MANAGED");
  if (policy.mode === "LOCAL_ONLY") return local;
  if (policy.mode === "MANAGED_ONLY") return managed;
  if (policy.mode === "EXPLICIT_TARGET") return ordered.filter(t => t.id === policy.explicit_target_id);
  return [...local, ...(policy.allow_managed_fallback ? managed : [])];
}