import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assemblyRequestSchema, policyConfigSchema, PRIVACY, TRUST, productionContextIntegrationEnabled } from "./contracts";

const orgSchema = z.object({ org: z.string().uuid() }).strict();
export const getContext = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(i => orgSchema.parse(i)).handler(async ({ data, context }) => {
  const { data: member } = await context.supabase.rpc("is_org_member", { _org: data.org });
  if (!member) throw new Error("Workspace membership required.");
  const db = context.supabase;
  const [sources, policies, assemblies, apps, agents] = await Promise.all([
    db.from("context_sources").select("id,name,application_id,agent_id,category,privacy_class,trust_level,residency_region,local_only,content_version,expires_at,revoked_at,allowed_user_ids").eq("organization_id", data.org).order("created_at", { ascending: false }),
    db.from("context_policies").select("*").eq("organization_id", data.org).order("created_at", { ascending: false }),
    db.from("context_assemblies").select("id,status,policy_id,policy_version,task_id,implementation_version,evidence,duration_ms,created_at").eq("organization_id", data.org).order("created_at", { ascending: false }).limit(30),
    db.from("applications").select("id,name").eq("organization_id", data.org),
    db.from("agents").select("id,name,application_id").eq("organization_id", data.org),
  ]);
  if ([sources, policies, assemblies, apps, agents].some(r => r.error)) throw new Error("Context records unavailable.");
  // Assembly metadata is private to its actor, but revocation must also hide old source references.
  const accessibleSources = (sources.data ?? []).filter(s => s.allowed_user_ids.includes(context.userId));
  const visible = new Set(accessibleSources.filter(s => !s.revoked_at && Date.parse(s.expires_at) > Date.now()).map(s => s.id));
  const history = (assemblies.data ?? []).map(a => {
    const e = a.evidence as Record<string, unknown>;
    const decisions = Array.isArray(e?.['decisions']) ? e['decisions'].map((value: unknown) => {
      const d = value as Record<string, unknown>;
      const accessible = visible.has(String(d['source_id']));
      return { source_id: accessible ? String(d['source_id']) : null, disposition: String(d['disposition']), reasons: accessible && Array.isArray(d['reasons']) ? d['reasons'].map(String) : ["SOURCE_NOT_ACCESSIBLE"], bytes: accessible ? Number(d['bytes']) : 0, redacted: accessible && d['redacted'] === true, truncated: accessible && d['truncated'] === true };
    }) : [];
    return { ...a, evidence: { decisions, supplied: false } };
  });
  return { sources: accessibleSources.map(({ allowed_user_ids: _acl, ...source }) => source), policies: policies.data ?? [], assemblies: history, apps: apps.data ?? [], agents: agents.data ?? [], actor: context.userId, integrationEnabled: productionContextIntegrationEnabled(process.env) };
});

const registerSchema = z.object({ org: z.string().uuid(), app: z.string().uuid(), agent: z.string().uuid().nullable(), name: z.string().trim().min(1).max(120), text: z.string().min(1).max(65536), privacy: z.enum(PRIVACY), trust: z.enum(TRUST), region: z.string().trim().min(1).max(80), localOnly: z.boolean(), expires: z.string().datetime() }).strict();
export const registerContextSource = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(i => registerSchema.parse(i)).handler(async ({ data, context }) => {
  const { data: admin } = await context.supabase.rpc("has_org_role", { _org: data.org, _min: "ADMIN" });
  if (!admin) throw new Error("Admin access required.");
  const { digest, containsRecognizableSecret } = await import("./assemble");
  if (new TextEncoder().encode(data.text).length > 65536 || containsRecognizableSecret(data.text)) throw new Error("Source is oversized or contains recognizable credential material.");
  const { data: row, error } = await context.supabase.from("context_sources").insert({ organization_id: data.org, application_id: data.app, agent_id: data.agent, name: data.name, owner_id: context.userId, allowed_user_ids: [context.userId], privacy_class: data.privacy, trust_level: data.trust, residency_region: data.region, local_only: data.localOnly, content_digest: await digest(data.text), expires_at: data.expires }).select("id").single();
  if (error || !row) throw new Error("Could not register source. Check scope and expiry (maximum 30 days).");
  return { id: row.id };
});
export const revokeContextSource = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(i => z.object({ org: z.string().uuid(), id: z.string().uuid() }).strict().parse(i)).handler(async ({ data, context }) => {
  const { data: admin } = await context.supabase.rpc("has_org_role", { _org: data.org, _min: "ADMIN" });
  if (!admin) throw new Error("Admin access required.");
  const { data: rows, error } = await context.supabase.from("context_sources").update({ revoked_at: new Date().toISOString() }).eq("id", data.id).eq("organization_id", data.org).select("id");
  if (error || !rows?.length) throw new Error("Source revocation not confirmed.");
  return { ok: true };
});
export const createContextPolicy = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(i => z.object({ org: z.string().uuid(), app: z.string().uuid(), agent: z.string().uuid().nullable(), config: policyConfigSchema }).strict().parse(i)).handler(async ({ data, context }) => {
  const { data: admin } = await context.supabase.rpc("has_org_role", { _org: data.org, _min: "ADMIN" });
  if (!admin) throw new Error("Admin access required.");
  const { data: row, error } = await context.supabase.from("context_policies").insert({ ...data.config, organization_id: data.org, application_id: data.app, agent_id: data.agent, created_by: context.userId }).select("id").single();
  if (error || !row) throw new Error("Policy could not be saved. Check source scope.");
  return { id: row.id };
});
export const inspectContextAssembly = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(i => assemblyRequestSchema.parse(i)).handler(async ({ data, context }) => {
  const { inspectContext } = await import("./service.server");
  return inspectContext(context.supabase, context.userId, data);
});