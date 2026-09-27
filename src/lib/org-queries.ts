import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type MemberRole = Database["public"]["Enums"]["member_role"];

export const ROLE_ORDER: MemberRole[] = ["PLATFORM_OWNER", "ORG_OWNER", "ADMIN", "DEVELOPER", "OPERATOR", "VIEWER"];
export const rank = (r: MemberRole | null | undefined) => (r ? ROLE_ORDER.length - ROLE_ORDER.indexOf(r) : 0);
export const atLeast = (r: MemberRole | null | undefined, min: MemberRole) => rank(r) >= rank(min);

export const ROLE_INFO: Record<MemberRole, string> = {
  PLATFORM_OWNER: "Full platform authority",
  ORG_OWNER: "Runs the organisation, including owners",
  ADMIN: "Manages members and settings",
  DEVELOPER: "Builds apps, agents and keys",
  OPERATOR: "Runs deployments and reruns",
  VIEWER: "Read-only access",
};

/** Organisations the signed-in user belongs to, with their role in each. */
export const myOrgsQuery = queryOptions({
  queryKey: ["orgs", "mine"],
  queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    const uid = u.user?.id;
    if (!uid) return [];
    const { data, error } = await supabase
      .from("organization_members")
      .select("role, organisations(id, name, slug, organization_type, billing_mode, plan, status, platform_fee_rate)")
      .eq("user_id", uid);
    if (error) throw error;
    return (data ?? [])
      .filter((m) => m.organisations)
      .map((m) => ({ ...m.organisations!, role: m.role }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const membersQuery = (orgId: string) =>
  queryOptions({
    queryKey: ["orgs", orgId, "members"],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("org_members_with_profiles", { _org: orgId });
      if (error) throw error;
      return data ?? [];
    },
  });

export const auditQuery = (orgId: string | "all") =>
  queryOptions({
    queryKey: ["audit", orgId],
    queryFn: async () => {
      let q = supabase
        .from("audit_events")
        .select("id, organization_id, actor_user_id, actor_type, action, entity_type, entity_id, previous_state, new_state, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
      if (orgId !== "all") q = q.eq("organization_id", orgId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
