import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Checks a provider's connection and marks which registered models it can serve. ADMIN+ only. */
export const checkProviderHealth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ providerId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: p, error } = await context.supabase
      .from("providers").select("id, organisation_id, slug, provider_type, connection_mode").eq("id", data.providerId).maybeSingle();
    if (error || !p) throw new Error("Provider not found");
    const { data: allowed } = await context.supabase.rpc("has_org_role", { _org: p.organisation_id, _min: "ADMIN" });
    if (!allowed) throw new Error("You need admin rights to check providers");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { isByokType, listProviderModels } = await import("@/lib/runtime/byok-adapters.server");

    let result: { ok: true; models: string[]; latencyMs: number } | { ok: false; status: number; message: string; latencyMs: number };
    if (p.slug === "lovable-ai") {
      const started = Date.now();
      try {
        const res = await fetch("https://ai.gateway.lovable.dev/v1/models", { headers: { Authorization: `Bearer ${process.env["LOVABLE_API_KEY"]}` } });
        const j = await res.json().catch(() => ({}));
        result = res.ok
          ? { ok: true, models: (j.data ?? []).map((m: { id: string }) => m.id), latencyMs: Date.now() - started }
          : { ok: false, status: res.status, message: j?.error?.message ?? "Managed AI check failed.", latencyMs: Date.now() - started };
      } catch {
        result = { ok: false, status: 0, message: "Could not reach managed AI.", latencyMs: Date.now() - started };
      }
    } else if (isByokType(p.provider_type)) {
      const { data: secret } = await supabaseAdmin.rpc("get_provider_secret", { _provider: p.id });
      result = secret ? await listProviderModels(p.provider_type, secret) : { ok: false, status: 0, message: "No key stored yet.", latencyMs: 0 };
    } else {
      result = { ok: false, status: 0, message: `${p.provider_type} has no live adapter yet.`, latencyMs: 0 };
    }

    const now = new Date().toISOString();
    const health = result.ok ? (result.latencyMs > 5000 ? "DEGRADED" : "HEALTHY") : "DOWN";
    await supabaseAdmin.from("providers").update({
      health_status: health, health_checked_at: now, health_latency_ms: result.latencyMs, health_error: result.ok ? null : result.message,
    }).eq("id", p.id);

    let available = 0, unavailable = 0;
    if (result.ok) {
      const set = new Set(result.models);
      const { data: models } = await supabaseAdmin.from("models").select("id, model_identifier").eq("provider_id", p.id);
      for (const m of models ?? []) {
        const ok = set.has(m.model_identifier);
        ok ? available++ : unavailable++;
        await supabaseAdmin.from("models").update({ availability: ok ? "AVAILABLE" : "UNAVAILABLE", availability_checked_at: now }).eq("id", m.id);
      }
    }
    return { health, latencyMs: result.latencyMs, error: result.ok ? null : result.message, providerModels: result.ok ? result.models.length : 0, available, unavailable };
  });
