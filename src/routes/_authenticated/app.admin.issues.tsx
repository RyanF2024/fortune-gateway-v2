import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Panel, StatusCapsule } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { fmtDate, issuesQuery, signupsQuery } from "@/lib/admin-queries";

export const Route = createFileRoute("/_authenticated/app/admin/issues")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Admin chat issues — FORTUNE//GATEWAY" },
      { name: "description", content: "Open and closed troubleshooting chats, with reopen and close actions." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: IssuesPage,
});

function IssuesPage() {
  const qc = useQueryClient();
  const issues = useQuery(issuesQuery);
  const signups = useQuery(signupsQuery);
  const [filter, setFilter] = useState<"open" | "closed" | "all">("open");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const emails = new Map((signups.data ?? []).map((u) => [u.id, u.email]));
  const all = issues.data ?? [];
  const rows = filter === "all" ? all : all.filter((x) => x.issue_state === filter);

  async function setState(id: string, state: "open" | "closed") {
    setBusy(id);
    setErr(null);
    const { error } = await supabase.rpc("admin_set_issue_state", { _id: id, _state: state });
    if (error) setErr(error.message);
    await qc.invalidateQueries({ queryKey: ["admin", "issues"] });
    setBusy(null);
  }

  return (
    <Panel
      title="Chat issues"
      action={
        <div className="flex gap-1" role="tablist">
          {(["open", "closed", "all"] as const).map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-sm px-2 py-1 font-mono text-[11px] uppercase tracking-[0.12em] ${
                filter === f ? "bg-graphite text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {f} ({f === "all" ? all.length : all.filter((x) => x.issue_state === f).length})
            </button>
          ))}
        </div>
      }
    >
      {err && <p className="mb-3 text-sm text-blocked">{err}</p>}
      {issues.isLoading ? <p className="mono-label">loading…</p> : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No {filter === "all" ? "" : filter} issues.</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((x) => (
            <li key={x.id} className="py-3" data-testid="issue-row">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <button onClick={() => setOpenId(openId === x.id ? null : x.id)} className="min-w-0 flex-1 text-left">
                  <p className="line-clamp-2 text-sm text-foreground">{x.prompt}</p>
                  <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                    {fmtDate(x.created_at)} · {emails.get(x.user_id) ?? x.user_id.slice(0, 8)}
                    {x.duration_ms != null ? ` · ${(x.duration_ms / 1000).toFixed(1)}s` : ""}
                  </p>
                </button>
                <div className="flex items-center gap-2">
                  <StatusCapsule tone={x.status === "ok" ? "verified" : x.status === "error" ? "blocked" : "attention"}>
                    {x.status}
                  </StatusCapsule>
                  <StatusCapsule tone={x.issue_state === "open" ? "attention" : "verified"}>{x.issue_state}</StatusCapsule>
                  <button
                    disabled={busy === x.id}
                    onClick={() => setState(x.id, x.issue_state === "open" ? "closed" : "open")}
                    className="rounded-sm border border-border px-3 py-1 text-xs text-foreground hover:border-primary disabled:opacity-50"
                  >
                    {x.issue_state === "open" ? "Close" : "Reopen"}
                  </button>
                </div>
              </div>
              {openId === x.id && (
                <div className="mt-3 space-y-2 rounded-sm bg-void p-3 text-sm">
                  <p className="whitespace-pre-wrap text-foreground">{x.prompt}</p>
                  {x.error && <p className="text-blocked">{x.error}</p>}
                  {x.response_excerpt && (
                    <p className="whitespace-pre-wrap text-muted-foreground">{x.response_excerpt}</p>
                  )}
                  {x.resolved_at && <p className="mono-label">closed {fmtDate(x.resolved_at)}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
