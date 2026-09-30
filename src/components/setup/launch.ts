import { supabase } from "@/integrations/supabase/client";
import type { SetupConfig } from "./config";

const PROVIDER_TYPES = ["openai", "anthropic", "google"];

/** Saves the organisation, provider and gateway described by the wizard. Throws on the first failure. */
export async function launchSetup(userId: string, c: SetupConfig) {
  const { data: org, error: e1 } = await supabase.from("organisations")
    .insert({ user_id: userId, name: c.orgName.trim(), environment: c.environment, region: c.region }).select("id").single();
  if (e1) throw e1;
  const { data: prov, error: e2 } = await supabase.from("providers").insert({
    user_id: userId, organisation_id: org.id, provider: c.provider, name: c.provider, key_ref: c.keyRef.trim(),
    provider_type: (PROVIDER_TYPES.includes(c.provider) ? c.provider.toUpperCase() : "CUSTOM") as "OPENAI" | "ANTHROPIC" | "GOOGLE" | "CUSTOM",
  }).select("id").single();
  if (e2) throw e2;
  const { error: e3 } = await supabase.from("gateways").insert({
    user_id: userId, organisation_id: org.id, provider_id: prov.id, name: c.gatewayName.trim(), strategy: c.strategy, fallback: c.fallback,
    max_cost_per_request: Number(c.maxCostPerRequest), pii_redaction: c.piiRedaction, budget_cap: Number(c.budgetCap),
  });
  if (e3) throw e3;
}
