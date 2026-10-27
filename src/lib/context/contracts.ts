import { z } from "zod";
import type { CandidateTarget } from "@/lib/fabric/types";

export const PRIVACY = ["PUBLIC", "INTERNAL", "CONFIDENTIAL", "RESTRICTED"] as const;
export const TRUST = ["UNTRUSTED", "STANDARD", "TRUSTED", "VERIFIED"] as const;
export const IMPLEMENTATION = "v3.b05.1";
export const ESTIMATOR = "utf8-byte-upper-bound-v1";
export const inputSchema = z.object({ source: z.string().uuid(), text: z.string().max(65536) }).strict();
export const assemblyRequestSchema = z.object({ org: z.string().uuid(), policy: z.string().uuid(), target: z.string().uuid(), task: z.string().uuid().optional(), items: z.array(inputSchema).max(32) }).strict();
export type AssemblyRequest = z.infer<typeof assemblyRequestSchema>;
export type ContextSource = {
  id: string; organization_id: string; application_id: string | null; agent_id: string | null;
  category: string; owner_id: string; allowed_user_ids: string[]; privacy_class: string; trust_level: string;
  residency_region: string; local_only: boolean; content_version: number; content_digest: string;
  expires_at: string; revoked_at: string | null;
};
export const policyConfigSchema = z.object({
  name: z.string().trim().min(1).max(120), allowed_source_ids: z.array(z.string().uuid()).min(1).max(32), required_source_ids: z.array(z.string().uuid()).max(32),
  privacy_classes: z.array(z.enum(PRIVACY)).min(1), trust_levels: z.array(z.enum(TRUST)).min(1), residency_region: z.string().trim().min(1).max(80),
  local_only: z.boolean(), max_bytes: z.number().int().min(1).max(65536), token_budget: z.number().int().min(1).max(65536),
  reserved_tokens: z.number().int().min(0).max(65536), output_tokens: z.number().int().min(1).max(65536),
  allow_partial: z.boolean(), overflow: z.enum(["BLOCK", "OMIT", "TRUNCATE"]), redact_email: z.boolean(),
}).strict().refine(p => p.required_source_ids.every(s => p.allowed_source_ids.includes(s)), "Required sources must be allowed.");
export type ContextPolicy = z.infer<typeof policyConfigSchema> & { id: string; organization_id: string; application_id: string; agent_id: string | null; version: number };
export type ContextScope = { org: string; app: string; agent: string | null; actor: string; member: boolean; now: string };
export type ItemDecision = { source_id: string | null; source_version: number | null; disposition: "INCLUDED" | "EXCLUDED"; reasons: string[]; bytes: number; redacted: boolean; truncated: boolean };
export type ContextSegment = { source_id: string; source_version: number; category: string; classification: string; trust: string; authority: "UNTRUSTED_DATA"; content: string };
export type ContextBudget = { advertised: number | null; verified: number | null; effective: number | null; max_safe: number | null; target_limit_basis: string; usable_tokens: number; max_bytes: number; estimated_tokens: number; estimator: typeof ESTIMATOR; actual_tokens: null };
export type ContextResult = {
  id: string; status: "ASSEMBLED" | "PARTIAL" | "FAILED" | "CANCELLED"; evidence_state: "CONDITIONAL" | "BLOCKED";
  policy_version: number; implementation_version: typeof IMPLEMENTATION; decisions: ItemDecision[]; reasons: string[];
  segments: ContextSegment[]; integrity: string | null; integrity_verified: boolean; budget: ContextBudget;
  supplied: false; execution_id: null; reconstruction: "UNAVAILABLE_RAW_CONTENT_NOT_RETAINED";
};
export type AssemblyInput = { scope: ContextScope; policy: ContextPolicy; sources: ContextSource[]; items: { source: string; text: string }[]; target: CandidateTarget };
export const productionContextIntegrationEnabled = (_env: Record<string, string | undefined>) => false;

export function contextSourceAccess(s: ContextSource, scope: ContextScope): boolean {
  return scope.member && s.organization_id === scope.org && s.allowed_user_ids.includes(scope.actor)
    && (s.application_id === null || s.application_id === scope.app) && (s.agent_id === null || s.agent_id === scope.agent);
}