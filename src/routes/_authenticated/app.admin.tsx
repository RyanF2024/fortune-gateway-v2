import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { pageMeta } from "@/lib/seo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";
import { adminStatusQuery } from "@/lib/admin-queries";

export const Route = createFileRoute("/_authenticated/app/admin")({
  staticData: { sitemap: false },
  head: () => ({
    meta: pageMeta({ title: "Admin — FORTUNE//GATEWAY", description: "Admin console: sign-ups, active sessions and AI chat issues.", ogDescription: "Sign-ups, sessions and AI chat issue management." }),
  }),
  component: AdminLayout,
});

const ADMIN_NAV = [
  { label: "Overview", to: "/app/admin" },
  { label: "Platform", to: "/app/admin/platform" },
  { label: "Billing", to: "/app/admin/billing" },
  { label: "Enterprise", to: "/app/admin/enterprise" },
  { label: "Partners", to: "/app/admin/partners" },
  { label: "Sign-ups", to: "/app/admin/signups" },
  { label: "Sessions", to: "/app/admin/sessions" },
  { label: "Chat issues", to: "/app/admin/issues" },
] as const;

function AdminLayout() {
  const qc = useQueryClient();
  const status = useQuery(adminStatusQuery);
  const [claimError, setClaimError] = useState<string | null>(null);

  if (status.isLoading)
    return (
      <AppShell live title="Admin">
        <p className="mono-label">checking access…</p>
      </AppShell>
    );

  if (!status.data?.isAdmin) {
    return (
      <AppShell live title="Admin" subtitle="Restricted to platform administrators.">
        <Panel>
          {status.data?.adminExists ? (
            <p className="text-sm text-muted-foreground">
              You don't have admin access. Ask an existing admin to grant it.
            </p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                No administrator has been set up yet. Claim admin to become the first one.
              </p>
              <button
                onClick={async () => {
                  const { data, error } = await supabase.rpc("claim_first_admin");
                  if (error || !data) setClaimError(error?.message ?? "An admin already exists.");
                  qc.invalidateQueries({ queryKey: ["admin"] });
                }}
                className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
              >
                Claim admin
              </button>
              {claimError && <p className="text-sm text-blocked">{claimError}</p>}
            </div>
          )}
        </Panel>
      </AppShell>
    );
  }

  return (
    <AppShell live title="Admin" subtitle="Platform administration — live data.">
      <div className="flex flex-col gap-4 md:flex-row">
        <aside className="panel shrink-0 p-2 md:w-48" aria-label="Admin navigation">
          <div className="mono-label px-2 py-2">admin</div>
          <nav className="flex gap-1 overflow-x-auto md:flex-col">
            {ADMIN_NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                activeOptions={{ exact: true }}
                activeProps={{ className: "bg-graphite text-foreground border-l-runtime" }}
                className="whitespace-nowrap border-l border-transparent px-2 py-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </aside>
        <div className="min-w-0 flex-1">
          <Outlet />
        </div>
      </div>
    </AppShell>
  );
}
