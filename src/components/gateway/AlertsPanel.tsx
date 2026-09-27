import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { atLeast } from "@/lib/org-queries";
import { btnGhost, useCurrentOrg } from "@/lib/registry";

const RULE_LABEL: Record<string, string> = {
  FAILURE_RATE: "Failure rate", LATENCY_P95: "Slow responses", PROVIDER_DOWN: "Provider down", DAILY_SPEND: "Daily spend",
};

/** Open and acknowledged runtime alerts. Raised by fixed database rules after every run — no AI involved. */
export function AlertsPanel({ orgId, className }: { orgId: string; className?: string }) {
  const qc = useQueryClient();
  const { role } = useCurrentOrg();
  const canAct = atLeast(role, "OPERATOR");
  const [err, setErr] = useState<string | null>(null);
  const alerts = useQuery({
    queryKey: ["alerts", orgId],
    enabled: !!orgId,
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await supabase.from("runtime_alerts").select("id, rule, severity, status, message, last_seen")
        .eq("organization_id", orgId).neq("status", "RESOLVED").order("last_seen", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  async function act(id: string, status: "ACKNOWLEDGED" | "RESOLVED") {
    setErr(null);
    const { error } = await supabase.rpc("set_alert_status", { _id: id, _status: status });
    if (error) setErr(error.message);
    qc.invalidateQueries({ queryKey: ["alerts"] });
  }
  const rows = alerts.data ?? [];
  return (
    <Panel className={className ?? ""} title={`Alerts (${rows.length})`}>
      {!rows.length ? (
        <p className="text-sm text-muted-foreground">No open alerts. Rules checked after every run: failure rate, p95 latency, provider health, daily spend.</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 border-b border-border pb-2 last:border-0">
              <StatusCapsule tone={a.severity === "CRITICAL" ? "blocked" : "attention"}>{a.status === "ACKNOWLEDGED" ? "ACK" : a.severity}</StatusCapsule>
              <div className="min-w-[200px] flex-1">
                <div className="text-sm text-foreground">{RULE_LABEL[a.rule] ?? a.rule}</div>
                <div className="text-xs text-muted-foreground">{a.message} · {new Date(a.last_seen).toLocaleString()}</div>
              </div>
              {canAct && (
                <div className="flex gap-2">
                  {a.status === "OPEN" && <button className={btnGhost} onClick={() => act(a.id, "ACKNOWLEDGED")}>Acknowledge</button>}
                  <button className={btnGhost} onClick={() => act(a.id, "RESOLVED")}>Resolve</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {err && <p className="mt-2 text-sm text-blocked">{err}</p>}
    </Panel>
  );
}
