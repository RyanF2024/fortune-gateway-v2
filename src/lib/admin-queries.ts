import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const fmtDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleString() : "—");

export const adminStatusQuery = queryOptions({
  queryKey: ["admin", "status"],
  queryFn: async () => {
    const { data: u } = await supabase.auth.getUser();
    const uid = u.user?.id;
    if (!uid) return { isAdmin: false, adminExists: true };
    const [{ data: isAdmin }, { data: exists }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: uid, _role: "admin" }),
      supabase.rpc("admin_exists"),
    ]);
    return { isAdmin: !!isAdmin, adminExists: !!exists };
  },
});

export const signupsQuery = queryOptions({
  queryKey: ["admin", "signups"],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("admin_list_signups");
    if (error) throw error;
    return data ?? [];
  },
});

export const sessionsQuery = queryOptions({
  queryKey: ["admin", "sessions"],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("admin_list_sessions");
    if (error) throw error;
    return data ?? [];
  },
});

export const issuesQuery = queryOptions({
  queryKey: ["admin", "issues"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("troubleshoot_logs")
      .select("id, user_id, prompt, response_excerpt, status, error, duration_ms, created_at, issue_state, resolved_at")
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) throw error;
    return data ?? [];
  },
});
