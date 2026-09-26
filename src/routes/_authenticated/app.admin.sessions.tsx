import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { DataTable, Panel } from "@/components/gateway/primitives";
import { fmtDate, sessionsQuery } from "@/lib/admin-queries";

export const Route = createFileRoute("/_authenticated/app/admin/sessions")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Admin sessions — FORTUNE//GATEWAY" },
      { name: "description", content: "Who is signed in right now, with device and IP address." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SessionsPage,
});

function SessionsPage() {
  const q = useQuery(sessionsQuery);
  return (
    <Panel title={`Active sessions (${q.data?.length ?? 0})`}>
      {q.isLoading ? <p className="mono-label">loading…</p> : q.error ? (
        <p className="text-sm text-blocked">{(q.error as Error).message}</p>
      ) : (
        <DataTable
          columns={["user", "started", "last active", "ip", "device"]}
          rows={(q.data ?? []).map((x) => [
            x.email,
            fmtDate(x.created_at),
            fmtDate(x.updated_at),
            x.ip ?? "—",
            <span key="ua" className="line-clamp-1 max-w-xs text-xs text-muted-foreground">
              {x.user_agent ?? "—"}
            </span>,
          ])}
        />
      )}
    </Panel>
  );
}
