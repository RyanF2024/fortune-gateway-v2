import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function usePlaybookList(orgId: string | null | undefined) {
  return useQuery({
    queryKey: ["playbooks", orgId], enabled: !!orgId,
    queryFn: async () => {
      const [p, r] = await Promise.all([
        supabase.from("playbooks").select("id, name, description, purpose, category, status, current_version_id, updated_at, playbook_versions!playbook_versions_playbook_id_fkey(id, version_number, status)").eq("organization_id", orgId!).order("updated_at", { ascending: false }),
        supabase.from("playbook_runs").select("playbook_id, status, cost, latency_ms, evaluation_summary, created_at").eq("organization_id", orgId!).order("created_at", { ascending: false }).limit(1000),
      ]);
      if (p.error) throw p.error;
      return (p.data ?? []).map((pb: any) => {
        const runs = (r.data ?? []).filter((x) => x.playbook_id === pb.id);
        const done = runs.filter((x) => x.status === "COMPLETED");
        const evald = done.filter((x) => x.evaluation_summary && (x.evaluation_summary as any).total > 0);
        const cur = pb.playbook_versions.find((v: any) => v.id === pb.current_version_id);
        return {
          ...pb, currentVersion: cur?.version_number ?? null, hasDraft: pb.playbook_versions.some((v: any) => v.status === "DRAFT"),
          runs: runs.length, lastRun: runs[0]?.created_at ?? null,
          avgCost: done.length ? done.reduce((s, x) => s + Number(x.cost), 0) / done.length : null,
          passRate: evald.length ? evald.filter((x) => (x.evaluation_summary as any).passed).length / evald.length : null,
        };
      });
    },
  });
}

