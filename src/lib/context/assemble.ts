import { contextSourceAccess, ESTIMATOR, IMPLEMENTATION, PRIVACY, TRUST, type AssemblyInput, type ContextBudget, type ContextResult, type ContextSegment, type ItemDecision } from "./contracts";

const bytes = (s: string) => new TextEncoder().encode(s).length;
export async function digest(s: string): Promise<string> {
  const value = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(value), b => b.toString(16).padStart(2, "0")).join("");
}
const secretPattern = /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{12,}|sb_secret_[A-Za-z0-9_-]+|fn_node_[A-Za-z0-9]+)|\bBearer\s+[A-Za-z0-9._-]{8,}|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|(?:api[_ -]?key|password|secret|access[_ -]?token)\s*[:=]\s*\S+)/i;
export const containsRecognizableSecret = (text: string) => secretPattern.test(text);
const canonical = (input: AssemblyInput, budget: ContextBudget, segments: ContextSegment[]) => JSON.stringify({
  implementation: IMPLEMENTATION, policy: input.policy,
  target: input.target.id, budget, segments,
  sources: segments.map(segment => { const s = input.sources.find(s => s.id === segment.source_id); return s ? { id: s.id, version: s.content_version, digest: s.content_digest, privacy: s.privacy_class, trust: s.trust_level, region: s.residency_region, local_only: s.local_only, expires: s.expires_at } : null; }),
});
export async function verifyIntegrity(input: AssemblyInput, result: ContextResult): Promise<boolean> {
  return result.integrity !== null && result.integrity === await digest(canonical(input, result.budget, result.segments));
}

/** No I/O, retrieval, routing, tools, inference or authority changes. Payload is transient untrusted data. */
export async function assembleContext(input: AssemblyInput): Promise<ContextResult> {
  const { scope, policy: p, target } = input;
  const c = target.contextWindow;
  const entries: [string, number | null | undefined][] = [["MAX_SAFE", c.maxSafe], ["EFFECTIVE", c.effective], ["VERIFIED", c.verified], ["ADVERTISED_ONLY", c.advertised]];
  const limit = entries.find(([, n]) => n !== null && n !== undefined && Number.isSafeInteger(n) && n > 0);
  const usable = Math.max(0, Math.min(p.token_budget, (limit?.[1] ?? 0) - p.reserved_tokens - p.output_tokens));
  const budget: ContextBudget = { advertised: c.advertised ?? null, verified: c.verified ?? null, effective: c.effective ?? null, max_safe: c.maxSafe ?? null, target_limit_basis: limit?.[0] ?? "UNKNOWN", usable_tokens: usable, max_bytes: p.max_bytes, estimated_tokens: 0, estimator: ESTIMATOR, actual_tokens: null };
  const decisions: ItemDecision[] = [], segments: ContextSegment[] = [], reasons: string[] = [];
  if (!scope.member || p.organization_id !== scope.org || p.application_id !== scope.app || p.agent_id !== scope.agent) reasons.push("POLICY_SCOPE_DENIED");
  if (target.status !== "ACTIVE" || !target.modelActive) reasons.push("TARGET_UNAVAILABLE");
  if (p.local_only && target.kind !== "NODE") reasons.push("LOCAL_ONLY_TARGET_DENIED");
  if (!target.residencyRegions.includes(p.residency_region)) reasons.push("TARGET_RESIDENCY_DENIED");
  if (!limit || usable === 0) reasons.push("BUDGET_UNAVAILABLE");
  const requestBytes = input.items.reduce((n, i) => n + bytes(i.text), 0);
  if (requestBytes > 65536 || input.items.length > 32) reasons.push("REQUEST_TOO_LARGE");
  const seen = new Set<string>(), contentSeen = new Set<string>();
  // Stable UTF-16 lexical source order, independent of submission order and locale.
  const items = [...input.items].sort((a, b) => a.source < b.source ? -1 : a.source > b.source ? 1 : a.text < b.text ? -1 : a.text > b.text ? 1 : 0);
  for (const item of items) {
    const s = input.sources.find(source => source.id === item.source);
    const visible = s && contextSourceAccess(s, scope);
    const d: ItemDecision = { source_id: visible ? s.id : null, source_version: visible ? s.content_version : null, disposition: "EXCLUDED", reasons: [], bytes: 0, redacted: false, truncated: false };
    decisions.push(d);
    if (!visible) { d.reasons.push("SOURCE_NOT_ACCESSIBLE"); continue; }
    if (reasons.length) { d.reasons.push("ASSEMBLY_BLOCKED"); continue; }
    if (!p.allowed_source_ids.includes(s.id)) d.reasons.push("SOURCE_NOT_ALLOWED");
    if (seen.has(s.id)) d.reasons.push("DUPLICATE_SOURCE");
    seen.add(s.id);
    if (s.category !== "EXPLICIT_INPUT") d.reasons.push("UNSUPPORTED_SOURCE");
    if (!s.residency_region || s.residency_region !== p.residency_region) d.reasons.push("RESIDENCY_DENIED");
    if (!(PRIVACY as readonly string[]).includes(s.privacy_class) || !p.privacy_classes.includes(s.privacy_class as typeof PRIVACY[number]) || !target.privacyClasses.includes(s.privacy_class)) d.reasons.push("PRIVACY_DENIED");
    if (!(TRUST as readonly string[]).includes(s.trust_level) || !p.trust_levels.includes(s.trust_level as typeof TRUST[number])) d.reasons.push("TRUST_DENIED");
    if (s.local_only && target.kind !== "NODE") d.reasons.push("LOCAL_ONLY_TARGET_DENIED");
    if (s.revoked_at) d.reasons.push("SOURCE_REVOKED");
    if (!Number.isFinite(Date.parse(scope.now)) || !Number.isFinite(Date.parse(s.expires_at)) || Date.parse(s.expires_at) <= Date.parse(scope.now)) d.reasons.push("SOURCE_EXPIRED");
    if (!s.content_digest || s.content_digest !== await digest(item.text)) d.reasons.push("SOURCE_INTEGRITY_MISMATCH");
    if (containsRecognizableSecret(item.text)) d.reasons.push("SECRET_MATERIAL_BLOCKED");
    if (!item.text.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(item.text) || /<(?:script|iframe|object)\b/i.test(item.text)) d.reasons.push("NORMALISATION_UNSUPPORTED");
    if (d.reasons.length) continue;
    let content = item.text.normalize("NFC").replace(/\r\n?/g, "\n");
    if (p.redact_email) { const redacted = content.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[EMAIL_REDACTED]"); d.redacted = redacted !== content; content = redacted; }
    const contentHash = await digest(content);
    if (contentSeen.has(contentHash) && !p.required_source_ids.includes(s.id)) { d.reasons.push("DUPLICATE_CONTENT"); continue; }
    const segment = (body: string): ContextSegment => ({ source_id: s.id, source_version: s.content_version, category: s.category, classification: s.privacy_class, trust: s.trust_level, authority: "UNTRUSTED_DATA", content: body });
    const cap = Math.min(p.max_bytes, usable);
    const fits = (body: string) => bytes(JSON.stringify([...segments, segment(body)])) <= cap;
    if (!fits(content)) {
      if (p.required_source_ids.includes(s.id) || p.overflow === "BLOCK") { d.reasons.push("BUDGET_EXCEEDED"); reasons.push("BUDGET_EXCEEDED"); continue; }
      if (p.overflow === "OMIT") { d.reasons.push("BUDGET_OMITTED"); continue; }
      const chars = Array.from(content); let lo = 0, hi = chars.length;
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (fits(chars.slice(0, mid).join(""))) lo = mid; else hi = mid - 1; }
      content = chars.slice(0, lo).join("");
      if (!content.length) { d.reasons.push("BUDGET_OMITTED"); continue; }
      d.truncated = true;
    }
    contentSeen.add(contentHash); segments.push(segment(content)); d.disposition = "INCLUDED"; d.bytes = bytes(content); d.reasons.push(d.truncated ? "TRUNCATED" : d.redacted ? "REDACTED" : "INCLUDED");
  }
  const included = new Set(segments.map(s => s.source_id));
  if (p.required_source_ids.some(id => !included.has(id))) reasons.push("REQUIRED_CONTEXT_MISSING");
  if (segments.length === 0) reasons.push("NO_CONTEXT_INCLUDED");
  const partial = decisions.some(d => d.disposition === "EXCLUDED" || d.truncated);
  if (partial && !p.allow_partial) reasons.push("PARTIAL_NOT_ALLOWED");
  if (bytes(JSON.stringify(segments)) > Math.min(p.max_bytes, usable)) reasons.push("FINAL_BUDGET_EXCEEDED");
  if (reasons.length) segments.splice(0);
  budget.estimated_tokens = segments.length ? bytes(JSON.stringify(segments)) : 0;
  const result: ContextResult = { id: crypto.randomUUID(), status: reasons.length ? "FAILED" : partial ? "PARTIAL" : "ASSEMBLED", evidence_state: reasons.length ? "BLOCKED" : "CONDITIONAL", policy_version: p.version, implementation_version: IMPLEMENTATION, decisions, reasons: [...new Set(reasons)], segments, integrity: reasons.length ? null : await digest(canonical(input, budget, segments)), integrity_verified: false, budget, supplied: false, execution_id: null, reconstruction: "UNAVAILABLE_RAW_CONTENT_NOT_RETAINED" };
  result.integrity_verified = await verifyIntegrity(input, result);
  return result;
}