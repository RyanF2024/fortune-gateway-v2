// Public onboarding: builds a new organisation, its agents, limits and first change request.
// Every write uses the signed-in browser client, so the usual membership rules apply.
import { supabase } from "@/integrations/supabase/client";

export type OnboardAgent = { name: string; purpose: string; instructions: string };
export type OnboardLimit = { maxTraffic: number; modes: string[]; permitsPerDay: number };
export type OnboardChange = {
  agentIndex: number; changeClass: string; riskClass: string; mode: "SHADOW" | "CANARY" | "FULL";
  traffic: number; justification: string; newInstructions: string;
};

export const CHANGE_CLASSES = ["PROMPT", "CONTEXT", "RETRIEVAL", "CACHE", "MODEL", "ROUTING", "TOOL_POLICY", "WORKFLOW", "AGENT_CONFIGURATION"];
export const RISK_CLASSES = ["LOW", "MEDIUM", "HIGH"];
export const MODES = ["SHADOW", "CANARY", "FULL"] as const;

export const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "agent";

/** Clamps a requested traffic share to the agent's limit and allowed modes. */
export function fitChangeToLimit(change: OnboardChange, limit: OnboardLimit): string | null {
  if (!limit.modes.includes(change.mode)) return `This agent's limits don't allow ${change.mode.toLowerCase()} changes`;
  if (change.traffic > limit.maxTraffic) return `This agent's limit is ${limit.maxTraffic}% of traffic`;
  return null;
}

async function must<T>(p: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  if (data == null) throw new Error("Nothing was saved");
  return data as NonNullable<T>;
}

export async function runOnboarding(orgName: string, agents: OnboardAgent[], limits: OnboardLimit[], change: OnboardChange) {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error("Sign in before creating an organisation.");
  if (!agents.length || agents.length !== limits.length || !agents[change.agentIndex]) {
    throw new Error("Each agent needs limits and a valid change target.");
  }
  const org = await must(supabase.from("organisations").insert({ name: orgName.trim(), user_id: user.id }).select("id").single());
  const app = await must(supabase.from("applications").insert({ organization_id: org.id, name: `${orgName.trim()} agents`, slug: "agents" }).select("id").single());
  const created: { id: string; versionId: string }[] = [];
  for (const [i, a] of agents.entries()) {
    const ag = await must(supabase.from("agents").insert({
      organization_id: org.id, application_id: app.id, name: a.name.trim(), slug: `${slugify(a.name)}-${i + 1}`, purpose: a.purpose.trim(),
    }).select("id").single());
    const v1 = await must(supabase.rpc("create_agent_version", {
      _agent: ag.id, _system_prompt: a.instructions, _model: "", _effort: "", _cache: false, _tools: [], _notes: "Initial version (onboarding)", _activate: false,
    }));
    const l = limits[i];
    if (!l) throw new Error("Each agent needs limits.");
    await must(supabase.from("accept_agent_limits").insert({
      organization_id: org.id, agent_id: ag.id, max_traffic_percent: l.maxTraffic, allowed_modes: l.modes, max_permits_per_day: l.permitsPerDay, note: "Set during onboarding",
    }).select("id").single());
    created.push({ id: ag.id, versionId: v1 as string });
  }
  const target = created[change.agentIndex];
  if (!target) throw new Error("Pick an agent for the change request.");
  const v2 = await must(supabase.rpc("create_agent_version", {
    _agent: target.id, _system_prompt: change.newInstructions, _model: "", _effort: "", _cache: false, _tools: [], _notes: change.justification.slice(0, 500), _activate: false,
  }));
  const req = await must(supabase.from("accept_requests").insert({
    organization_id: org.id, agent_id: target.id, version_id: v2 as string, change_class: change.changeClass, risk_class: change.riskClass,
    deployment_mode: change.mode, requested_traffic_percent: change.traffic, justification: change.justification.trim(), requested_by: user.id,
  }).select("id").single());
  return { orgId: org.id, requestId: req.id };
}
