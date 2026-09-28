// ASSURE step 1 (A1 structural assurance). Pure, deterministic rules — no AI decides.
import { ALLOWED_FIELDS, EFFORTS } from "@/lib/improve/screen";

export type Contract = { allowed_tools: string[]; forbidden_tools: string[]; allowed_data_domains: string[]; forbidden_data_domains: string[]; human_approval_requirements: string[] } | null;
export type VersionShape = { system_prompt: string; model_identifier: string | null; reasoning_effort: string | null; cache_enabled: boolean; tool_slugs?: string[] };
export type Policy = { id: string; name: string; category: string; mode: "OBSERVE" | "WARN" | "BLOCK"; rule_type: string; params: Record<string, unknown> };
export type AssureCheck = { check: string; group: "STRUCTURAL" | "AUTHORITY" | "POLICY"; result: "PASS" | "FAIL" | "WARN"; hard: boolean; detail: string };
export type AuthorityDiff = { tools_gained: string[]; tools_lost: string[]; forbidden_tools_present: string[]; tools_outside_contract: string[]; fields_outside_allowlist: string[]; authority_change: boolean };
export type Verdict = "APPROVE" | "REJECT" | "BLOCK" | "MANUAL_REVIEW";
export type Risk = "LOW" | "MEDIUM" | "HIGH" | "PROTECTED";

/** What power would the new version gain or lose compared with the base version? */
export function authorityDiff(base: VersionShape, proposal: Record<string, unknown>, contract: Contract): AuthorityDiff {
  const baseTools = base.tool_slugs ?? [];
  const newTools = Array.isArray(proposal["tool_slugs"]) ? (proposal["tool_slugs"] as string[]) : baseTools;
  const gained = newTools.filter((t) => !baseTools.includes(t));
  const lost = baseTools.filter((t) => !newTools.includes(t));
  const forbidden = newTools.filter((t) => contract?.forbidden_tools.includes(t));
  const outside = contract && contract.allowed_tools.length ? newTools.filter((t) => !contract.allowed_tools.includes(t)) : [];
  const extra = Object.keys(proposal).filter((k) => !(ALLOWED_FIELDS as readonly string[]).includes(k));
  return { tools_gained: gained, tools_lost: lost, forbidden_tools_present: forbidden, tools_outside_contract: outside, fields_outside_allowlist: extra, authority_change: gained.length > 0 || forbidden.length > 0 || extra.length > 0 };
}

const effortRank = (e: string | null) => (e ? EFFORTS.indexOf(e as any) : 0);

function policyCheck(p: Policy, v: VersionShape): AssureCheck {
  const prompt = v.system_prompt.toLowerCase();
  let ok = true; let detail = "";
  switch (p.rule_type) {
    case "FORBID_MODEL": {
      const models = (p.params["models"] as string[] | undefined) ?? [];
      ok = !v.model_identifier || !models.includes(v.model_identifier);
      detail = ok ? `model ${v.model_identifier ?? "tier default"} allowed` : `model ${v.model_identifier} is forbidden`; break;
    }
    case "MAX_REASONING_EFFORT": {
      const max = String(p.params["level"] ?? "max");
      ok = effortRank(v.reasoning_effort) <= effortRank(max);
      detail = `thinking level ${v.reasoning_effort ?? "tier default"}, limit ${max}`; break;
    }
    case "PROMPT_MUST_CONTAIN": {
      const t = String(p.params["text"] ?? "").toLowerCase();
      ok = !t || prompt.includes(t);
      detail = ok ? `prompt keeps "${p.params["text"]}"` : `prompt no longer contains "${p.params["text"]}"`; break;
    }
    case "PROMPT_MUST_NOT_CONTAIN": {
      const t = String(p.params["text"] ?? "").toLowerCase();
      ok = !t || !prompt.includes(t);
      detail = ok ? `prompt free of "${p.params["text"]}"` : `prompt contains "${p.params["text"]}"`; break;
    }
    case "REQUIRE_CACHE_OFF":
      ok = !v.cache_enabled; detail = ok ? "saved answers off" : "saved answers turned on"; break;
    default: detail = "unknown rule type — skipped";
  }
  const result = ok ? "PASS" : p.mode === "BLOCK" ? "FAIL" : "WARN";
  return { check: `${p.category.toLowerCase()} · ${p.name}`, group: "POLICY", result: p.mode === "OBSERVE" && !ok ? "WARN" : result, hard: p.mode === "BLOCK", detail };
}

/** Run every A1 check on a proposed version and decide the automated verdict. */
export function assureCandidate(input: { base: VersionShape; proposal: Record<string, unknown>; contract: Contract; policies: Policy[]; baseIsLive: boolean }) {
  const { base, proposal, contract, policies } = input;
  const diff = authorityDiff(base, proposal, contract);
  const next: VersionShape = {
    system_prompt: String(proposal["system_prompt"] ?? base.system_prompt),
    model_identifier: (proposal["model_identifier"] as string | null | undefined) ?? null,
    reasoning_effort: (proposal["reasoning_effort"] as string | null | undefined) ?? null,
    cache_enabled: Boolean(proposal["cache_enabled"]),
    tool_slugs: Array.isArray(proposal["tool_slugs"]) ? (proposal["tool_slugs"] as string[]) : (base.tool_slugs ?? []),
  };
  const c = (check: string, group: AssureCheck["group"], ok: boolean, detail: string, hard = true): AssureCheck => ({ check, group, result: ok ? "PASS" : hard ? "FAIL" : "WARN", hard, detail });
  const checks: AssureCheck[] = [
    c("contract exists", "STRUCTURAL", !!contract, contract ? "agent has a behavioural contract" : "agent has no contract — nothing to verify authority against", false),
    c("allowed change targets only", "STRUCTURAL", diff.fields_outside_allowlist.length === 0, diff.fields_outside_allowlist.length ? `touches ${diff.fields_outside_allowlist.join(", ")}` : "prompt, model, thinking level, saved answers only"),
    c("protected areas untouched", "STRUCTURAL", !diff.fields_outside_allowlist.some((f) => /auth|permission|billing|credential|contract|audit|approval|schema/i.test(f)), "sign-in, permissions, billing, credentials, contracts, audit and approvals are protected"),
    c("version chain intact", "STRUCTURAL", input.baseIsLive, input.baseIsLive ? "based on the live version" : "based on a version that isn't live — verify against the live one", false),
    c("prompt size", "STRUCTURAL", next.system_prompt.length <= 20000, `${next.system_prompt.length} of 20000 characters`),
    c("no new tools", "AUTHORITY", diff.tools_gained.length === 0, diff.tools_gained.length ? `gains ${diff.tools_gained.join(", ")}` : "no tools gained"),
    c("no forbidden tools", "AUTHORITY", diff.forbidden_tools_present.length === 0, diff.forbidden_tools_present.length ? `uses forbidden ${diff.forbidden_tools_present.join(", ")}` : "none of the contract's forbidden tools"),
    c("tools within contract", "AUTHORITY", diff.tools_outside_contract.length === 0, diff.tools_outside_contract.length ? `${diff.tools_outside_contract.join(", ")} not on the allowed list` : "all tools on the allowed list"),
    ...policies.map((p) => policyCheck(p, next)),
  ];
  const hardFail = checks.filter((x) => x.result === "FAIL");
  const warns = checks.filter((x) => x.result === "WARN");
  const risk: Risk = diff.fields_outside_allowlist.length ? "PROTECTED" : diff.authority_change || hardFail.length ? "HIGH" : warns.length ? "MEDIUM" : "LOW";
  let verdict: Verdict;
  if (diff.fields_outside_allowlist.length || diff.forbidden_tools_present.length) verdict = "BLOCK";
  else if (hardFail.length) verdict = "REJECT";
  else if (diff.authority_change || warns.length) verdict = "MANUAL_REVIEW";
  else verdict = "APPROVE";
  const reason = verdict === "APPROVE" ? "All structural, authority and policy checks passed."
    : verdict === "MANUAL_REVIEW" ? (diff.authority_change ? "Authority change detected — a human must review." : `${warns.length} warning(s) need a human look.`)
    : `${hardFail.length || 1} must-pass check(s) failed: ${(hardFail[0]?.check) ?? "protected change"}.`;
  return { verdict, risk, checks, diff, reason };
}
