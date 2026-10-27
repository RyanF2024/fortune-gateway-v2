import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { policySchema, rolloutEnabled } from "./dispatch-policy";
import { approvedEndpoint, enforceEgressBoundary, transportOrigins } from "./endpoint";

const scopeSchema = z.object({ org: z.string().uuid(), app: z.string().uuid().nullable().optional(), agent: z.string().uuid().nullable().optional() });
export const getDispatchAdmin = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input) => scopeSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("has_org_role", { _org: data.org, _min: "ADMIN" });
    if (error || !allowed) throw new Error("Admin rights required.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const [policies, transports, credentials, apps, agents] = await Promise.all([
      db.from("execution_policies").select("*").eq("organization_id", data.org).order("updated_at", { ascending: false }),
      db.from("execution_transports").select("target_id,endpoint,validated_at,validation_error,revoked_at,approved_at,input_rate_usd,output_rate_usd").eq("organization_id", data.org),
      db.from("node_credentials").select("id,node_id,token_prefix,expires_at,revoked_at,last_verified_at,last_status").eq("organization_id", data.org),
      db.from("applications").select("id,name").eq("organization_id", data.org),
      db.from("agents").select("id,name,application_id,active_version_id").eq("organization_id", data.org),
    ]);
    if ([policies, transports, credentials, apps, agents].some((x) => x.error)) throw new Error("Dispatch records could not be loaded.");
    const env = process.env;
    return { policies: policies.data ?? [], transports: transports.data ?? [], credentials: credentials.data ?? [], apps: apps.data ?? [], agents: agents.data ?? [],
      controls: { enabled: env["EXECUTION_FABRIC_DISPATCH"] === "true", scoped: !!data.app && rolloutEnabled(env, { org: data.org, app: data.app, agent: data.agent ?? null }), egress: env["EXECUTION_FABRIC_EGRESS_VERIFIED"] === "true", origins: transportOrigins(env) } };
  });

const actionSchema = z.object({ org: z.string().uuid(), action: z.enum(["save_rule", "disable_rule", "approve", "probe", "withdraw", "issue_key", "withdraw_key"]),
  id: z.string().uuid().optional(), policy: policySchema.optional(), endpoint: z.string().max(500).optional(), secret: z.string().min(1).max(4096).optional(),
  inputRate: z.number().nonnegative().optional(), outputRate: z.number().nonnegative().optional(), days: z.number().int().min(1).max(365).default(30) });
export const changeDispatchAdmin = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input) => actionSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: allowed, error } = await context.supabase.rpc("has_org_role", { _org: data.org, _min: "ADMIN" });
    if (error || !allowed) throw new Error("Admin rights required.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const checked = async (query: PromiseLike<{ error: unknown }>) => { const result = await query; if (result.error) throw new Error("The change could not be saved. Check the scope and current approval."); };
    if (data.action === "save_rule") {
      if (!data.policy || data.policy.organization_id !== data.org) throw new Error("Invalid rule scope.");
      const { version, hybrid_safety, ...fields } = data.policy;
      const policy = { ...fields, hybrid_safety: hybrid_safety ?? null };
      if (!policy.hybrid_safety) throw new Error("An explicit supplied-message safety contract is required.");
      if (data.id) {
        const result = await db.from("execution_policies").update(policy).eq("id", data.id).eq("organization_id", data.org).eq("version", version).select("id").maybeSingle();
        if (result.error || !result.data) throw new Error("This rule changed or is unavailable. Reload it before saving.");
      } else await checked(db.from("execution_policies").insert({ ...policy, created_by: context.userId }));
      return { ok: true, rawKey: null };
    }
    if (!data.id) throw new Error("Choose a record first.");
    if (data.action === "disable_rule") { await checked(db.from("execution_policies").update({ active: false }).eq("id", data.id).eq("organization_id", data.org)); return { ok: true, rawKey: null }; }
    if (data.action === "withdraw_key") { await checked(db.from("node_credentials").update({ revoked_at: new Date().toISOString() }).eq("id", data.id).eq("organization_id", data.org)); return { ok: true, rawKey: null }; }
    if (data.action === "issue_key") {
      const { data: node } = await db.from("compute_nodes").select("id").eq("id", data.id).eq("organization_id", data.org).maybeSingle();
      if (!node) throw new Error("Machine not found.");
      const { sha256 } = await import("@/lib/runtime/common.server");
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const rawKey = `fn_node_${Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("")}`;
      await checked(db.from("node_credentials").insert({ organization_id: data.org, node_id: node.id, token_hash: await sha256(rawKey), token_prefix: rawKey.slice(0, 16), expires_at: new Date(Date.now() + data.days * 86400000).toISOString(), created_by: context.userId }));
      return { ok: true, rawKey };
    }
    const { data: target } = await db.from("execution_targets").select("id,model_id,target_kind").eq("id", data.id).eq("organization_id", data.org).maybeSingle();
    if (!target || target.target_kind !== "NODE") throw new Error("Choose a machine target.");
    if (data.action === "withdraw") { await checked(db.from("execution_transports").update({ revoked_at: new Date().toISOString(), validated_at: null, verified_capabilities: [] }).eq("target_id", target.id).eq("organization_id", data.org)); return { ok: true, rawKey: null }; }
    const { targetSnapshot } = await import("@/lib/fabric/dispatch.server");
    if (data.action === "approve") {
      enforceEgressBoundary(process.env);
      if (!data.endpoint || !data.secret || data.inputRate === undefined || data.outputRate === undefined) throw new Error("Address, key and both prices are required.");
      const endpoint = approvedEndpoint(data.endpoint, transportOrigins(process.env));
      await checked(db.from("execution_transports").upsert({ target_id: target.id, organization_id: data.org, endpoint, endpoint_secret: data.secret, target_snapshot: await targetSnapshot(db, data.org, target.id), approved_by: context.userId, approved_at: new Date().toISOString(), revoked_at: null, validated_at: null, verified_capabilities: [], validation_error: "PROBE_REQUIRED", input_rate_usd: data.inputRate, output_rate_usd: data.outputRate, pricing_source: "ADMIN_APPROVED" }));
      return { ok: true, rawKey: null };
    }
    enforceEgressBoundary(process.env);
    const { data: transport } = await db.from("execution_transports").select("*").eq("target_id", target.id).eq("organization_id", data.org).is("revoked_at", null).maybeSingle();
    const { data: model } = await db.from("models").select("model_identifier").eq("id", target.model_id).eq("organization_id", data.org).maybeSingle();
    if (!transport || !model || transport.target_snapshot !== await targetSnapshot(db, data.org, target.id)) throw new Error("Approval is missing or setup changed.");
    const { runLocalAdapter } = await import("@/lib/fabric/openai-adapter.server");
    const result = await runLocalAdapter({ endpoint: transport.endpoint, origins: transportOrigins(process.env), secret: transport.endpoint_secret, model: model.model_identifier, messages: [{ role: "user", content: "Reply with OK." }], maxOutput: 8, signal: AbortSignal.timeout(15000) });
    const unchanged = transport.target_snapshot === await targetSnapshot(db, data.org, target.id);
    const success = result.ok && unchanged;
    const recorded = await db.rpc("fabric_record_validation", { _target: target.id, _snapshot: transport.target_snapshot, _approved_at: transport.approved_at, _ok: success, _error: result.ok ? "SETUP_CHANGED" : result.code });
    if (recorded.error || !recorded.data || !success) throw new Error("The text check failed or approval changed. No sending was enabled.");
    return { ok: true, rawKey: null };
  });