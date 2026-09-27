import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { myOrgsQuery } from "@/lib/org-queries";
import type { Database } from "@/integrations/supabase/types";
import type { SignalTone } from "@/lib/gateway-data";

type E = Database["public"]["Enums"];
export type AppStatus = E["app_status"];
export type AppEnv = E["app_environment"];
export type AgentStatus = E["agent_status"];
export type Autonomy = E["autonomy_level"];
export type ProviderType = E["provider_type"];
export type ModelStatus = E["model_status"];

export const APP_ENVS: AppEnv[] = ["DEVELOPMENT", "STAGING", "PRODUCTION"];
export const APP_STATUSES: AppStatus[] = ["ACTIVE", "PAUSED", "ARCHIVED"];
export const AGENT_STATUSES: AgentStatus[] = ["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"];
export const AUTONOMY: Autonomy[] = ["B0", "L1", "L2", "L3", "L4", "L5"];
export const PROVIDER_TYPES: ProviderType[] = ["OPENAI", "ANTHROPIC", "GOOGLE", "QWEN", "MISTRAL", "CUSTOM"];
export const CAPABILITIES = ["text", "vision", "tools", "json", "embeddings", "audio", "reasoning"];

export const AUTONOMY_INFO: Record<Autonomy, string> = {
  B0: "Blocked — no autonomous action",
  L1: "Suggests only; a human acts",
  L2: "Acts with approval on every step",
  L3: "Acts within limits; approval for risky steps",
  L4: "Acts freely within contract; humans review after",
  L5: "Fully autonomous within contract",
};

export const statusTone = (s: string): SignalTone =>
  s === "ACTIVE" || s === "CONFIGURED" ? "verified" : s === "PAUSED" || s === "DRAFT" || s === "NOT_CONFIGURED" || s === "DEPRECATED" ? "attention" : s === "ARCHIVED" || s === "DISABLED" ? "blocked" : "runtime";

export const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export const inputCls =
  "rounded-sm border border-border bg-void px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-primary";
export const btnPrimary = "rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50";
export const btnGhost = "rounded-sm border border-border px-3 py-1.5 text-xs text-foreground hover:border-primary disabled:opacity-50";

const KEY = "fg.current-org";

/** Current organisation picker shared across registry pages. */
export function useCurrentOrg() {
  const orgs = useQuery(myOrgsQuery);
  const [orgId, setOrgIdState] = useState("");
  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    const list = orgs.data ?? [];
    if (!list.length) return;
    if (!orgId || !list.some((o) => o.id === orgId)) {
      setOrgIdState(list.find((o) => o.id === saved)?.id ?? list[0]!.id);
    }
  }, [orgs.data, orgId]);
  const setOrgId = (id: string) => {
    localStorage.setItem(KEY, id);
    setOrgIdState(id);
  };
  const org = orgs.data?.find((o) => o.id === orgId);
  return { orgs: orgs.data ?? [], loading: orgs.isLoading, orgId, setOrgId, org, role: org?.role };
}
