import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { DataTable, Panel, StatusCapsule } from "@/components/gateway/primitives";
import { fmtDate, signupsQuery } from "@/lib/admin-queries";

export const Route = createFileRoute("/_authenticated/app/admin/signups")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Admin sign-ups — FORTUNE//GATEWAY" },
      { name: "description", content: "Every account: sign-up method, confirmation and last sign-in." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SignupsPage,
});

function SignupsPage() {
  const q = useQuery(signupsQuery);
  return (
    <Panel title={`Sign-ups (${q.data?.length ?? 0})`}>
      {q.isLoading ? <p className="mono-label">loading…</p> : q.error ? (
        <p className="text-sm text-blocked">{(q.error as Error).message}</p>
      ) : (
        <DataTable
          columns={["email", "method", "confirmed", "signed up", "last sign-in"]}
          rows={(q.data ?? []).map((u) => [
            u.email,
            u.provider,
            <StatusCapsule key="c" tone={u.confirmed ? "verified" : "attention"}>
              {u.confirmed ? "yes" : "pending"}
            </StatusCapsule>,
            fmtDate(u.created_at),
            fmtDate(u.last_sign_in_at),
          ])}
        />
      )}
    </Panel>
  );
}
