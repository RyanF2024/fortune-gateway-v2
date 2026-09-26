import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Metric, Panel } from "@/components/gateway/primitives";
import { fmtDate, issuesQuery, sessionsQuery, signupsQuery } from "@/lib/admin-queries";

export const Route = createFileRoute("/_authenticated/app/admin/")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Admin overview — FORTUNE//GATEWAY" },
      { name: "description", content: "Sign-ups, active sessions and AI chat issues at a glance." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminOverview,
});

function AdminOverview() {
  const signups = useQuery(signupsQuery);
  const sessions = useQuery(sessionsQuery);
  const issues = useQuery(issuesQuery);
  const s = signups.data ?? [];
  const l = issues.data ?? [];
  const weekAgo = Date.now() - 7 * 864e5;
  const open = l.filter((x) => x.issue_state === "open").length;
  const errors = l.filter((x) => x.status === "error").length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Metric
          label="total users"
          value={String(s.length)}
          note={`${s.filter((u) => new Date(u.created_at).getTime() > weekAgo).length} in last 7d`}
        />
        <Metric label="active sessions" value={String(sessions.data?.length ?? 0)} tone="verified" />
        <Metric label="open chat issues" value={String(open)} tone={open ? "attention" : "verified"} />
        <Metric label="ai errors" value={String(errors)} tone={errors ? "blocked" : "verified"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Latest sign-ups" action={<Link to="/app/admin/signups" className="mono-label hover:text-foreground">view all</Link>}>
          <ul className="space-y-2 text-sm">
            {s.slice(0, 5).map((u) => (
              <li key={u.id} className="flex justify-between gap-3">
                <span className="truncate text-foreground">{u.email}</span>
                <span className="font-mono text-xs text-muted-foreground">{fmtDate(u.created_at)}</span>
              </li>
            ))}
            {s.length === 0 && <li className="text-muted-foreground">No sign-ups yet.</li>}
          </ul>
        </Panel>
        <Panel title="Open chat issues" action={<Link to="/app/admin/issues" className="mono-label hover:text-foreground">manage</Link>}>
          <ul className="space-y-2 text-sm">
            {l.filter((x) => x.issue_state === "open").slice(0, 5).map((x) => (
              <li key={x.id} className="truncate text-foreground">{x.prompt}</li>
            ))}
            {open === 0 && <li className="text-muted-foreground">No open issues.</li>}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
