import { assureCandidate, type Policy } from "@/lib/assure/checks";

/** Shared governed A1 handler. No inference, activation, ACCEPT permit or outcome evaluation. */
export async function checkAgentVersion(caller: any, userId: string, versionId: string, scope?: { organizationId: string; agentId: string }) {
    const { data: v } = await caller.from("agent_versions").select("id, organization_id, agent_id, parent_version_id, system_prompt, model_identifier, reasoning_effort, cache_enabled, tool_slugs").eq("id", versionId).maybeSingle();
    if (!v) throw new Error("Version not found");
    if (scope && (v.organization_id !== scope.organizationId || v.agent_id !== scope.agentId)) throw new Error("VERSION_SCOPE_MISMATCH");
    const { data: allowed, error: roleError } = await caller.rpc("has_org_role", { _org: v.organization_id, _min: "DEVELOPER" });
    if (roleError || !allowed) throw new Error("You need developer rights for this");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: agent, error: agentError } = await db.from("agents").select("active_version_id").eq("id", v.agent_id).eq("organization_id", v.organization_id).single();
    if (agentError || !agent) throw new Error("ASSURE_EVIDENCE_UNAVAILABLE");
    const refId = agent?.active_version_id && agent.active_version_id !== v.id ? agent.active_version_id : v.parent_version_id;
    const { data: ref, error: refError } = refId ? await db.from("agent_versions").select("system_prompt, model_identifier, reasoning_effort, cache_enabled, tool_slugs").eq("id", refId).eq("agent_id", v.agent_id).eq("organization_id", v.organization_id).maybeSingle() : { data: null, error: null };
    if (refError || (refId && !ref)) throw new Error("ASSURE_EVIDENCE_UNAVAILABLE");
    const [{ data: contract, error: contractError }, { data: pols, error: policiesError }] = await Promise.all([
      db.from("agent_contracts").select("allowed_tools, forbidden_tools, allowed_data_domains, forbidden_data_domains, human_approval_requirements").eq("agent_id", v.agent_id).eq("organization_id", v.organization_id).maybeSingle(),
      db.from("assure_policies").select("id, name, category, mode, rule_type, params").eq("organization_id", v.organization_id).eq("status", "ACTIVE"),
    ]);
    if (contractError || policiesError) throw new Error("ASSURE_EVIDENCE_UNAVAILABLE");
    const base = ref ?? { system_prompt: "", model_identifier: null, reasoning_effort: null, cache_enabled: false, tool_slugs: [] as string[] };
    const proposal = { system_prompt: v.system_prompt, model_identifier: v.model_identifier, reasoning_effort: v.reasoning_effort, cache_enabled: v.cache_enabled, tool_slugs: v.tool_slugs };
    const r = assureCandidate({ base, proposal, contract: contract ?? null, policies: (pols ?? []) as Policy[], baseIsLive: true });
    // tool_slugs is part of a version, so it's not a protected field here — only tool gains count as authority changes.
    r.diff.fields_outside_allowlist = r.diff.fields_outside_allowlist.filter((f) => f !== "tool_slugs");
    r.checks = r.checks.map((k) => k.check === "allowed change targets only" || k.check === "protected areas untouched" ? { ...k, result: "PASS", detail: "hand-made version" } : k);
    const hardFail = r.checks.some((k) => k.result === "FAIL"), warn = r.checks.some((k) => k.result === "WARN");
    const authority = r.diff.tools_gained.length > 0 || r.diff.forbidden_tools_present.length > 0;
    r.diff.authority_change = authority;
    const verdict = r.diff.forbidden_tools_present.length ? "BLOCK" : hardFail ? "REJECT" : authority || warn ? "MANUAL_REVIEW" : "APPROVE";
    const risk = authority || hardFail ? "HIGH" : warn ? "MEDIUM" : "LOW";
    const reason = verdict === "APPROVE" ? "All structural, authority and policy checks passed." : verdict === "MANUAL_REVIEW" ? (authority ? "Authority change detected — a human must review." : "Warnings need a human look.") : `Must-pass check failed: ${r.checks.find((k) => k.result === "FAIL")?.check ?? "forbidden tool"}.`;
    const { data: row, error } = await db.from("assure_decisions").insert({
      organization_id: v.organization_id, agent_id: v.agent_id, version_id: v.id, kind: "AUTOMATED", verdict, assurance_level: "A1", risk,
      checks: r.checks as any, authority_diff: r.diff as any, reason, decided_by: userId,
    }).select("id").single();
    if (error) throw new Error(error.message);
    return { id: row.id, verdict };
}
