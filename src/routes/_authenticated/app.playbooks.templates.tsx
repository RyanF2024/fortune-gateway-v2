import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel } from "@/components/gateway/primitives";
import { NoOrg } from "@/components/gateway/OrgPicker";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg } from "@/lib/registry";
import { atLeast } from "@/lib/org-queries";
import { slugify } from "@/lib/playbooks/types";
import { TEMPLATES, type PbTemplate } from "@/lib/playbooks/templates";

export const Route = createFileRoute("/_authenticated/app/playbooks/templates")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Playbook templates — FORTUNE//GATEWAY" },
      { name: "description", content: "Ready-made playbooks you can copy, adjust and publish." },
      { property: "og:title", content: "Playbook templates — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Ready-made playbooks you can copy, adjust and publish." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Templates,
});

function Templates() {
  const { orgId, role, loading } = useCurrentOrg();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const canDev = atLeast(role, "DEVELOPER");
  if (!loading && !orgId) return <AppShell title="Playbook templates" live><NoOrg loading={loading} /></AppShell>;

  const use = async (t: PbTemplate) => {
    setBusy(t.key);
    try {
      const { data: u } = await supabase.auth.getUser();
      const { data: pb, error } = await supabase.from("playbooks").insert({ organization_id: orgId!, name: t.name, slug: `${slugify(t.name)}-${Math.random().toString(36).slice(2, 6)}`, purpose: t.purpose, category: t.category, template_key: t.key, created_by: u.user!.id }).select("id").single();
      if (error) throw error;
      const { error: e2 } = await supabase.from("playbook_versions").insert({ organization_id: orgId!, playbook_id: pb.id, version_number: 1, purpose: t.purpose, configuration: t.build(), change_note: `From template: ${t.name}`, created_by: u.user!.id });
      if (e2) throw e2;
      qc.invalidateQueries({ queryKey: ["playbooks", orgId] });
      toast.success("Draft created — review and publish it");
      nav({ to: "/app/playbooks/$id", params: { id: pb.id }, search: { tab: "edit" } });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <AppShell title="Playbook templates" subtitle="Start from a proven shape. Using a template creates a draft you can adjust before publishing." live>
      <Link to="/app/playbooks" className="mono-label hover:text-foreground">← playbooks</Link>
      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {TEMPLATES.map((t) => {
          const cfg = t.build();
          return (
            <Panel key={t.key} title={t.name}>
              <p className="mono-label">{t.category}</p>
              <p className="mt-2 text-sm">{t.purpose}</p>
              <ol className="mt-3 space-y-1 text-sm text-muted-foreground">
                {cfg.steps.map((s, i) => <li key={s.id}>{i + 1}. {s.name} <span className="text-xs">· {s.role}</span></li>)}
              </ol>
              {canDev ? <button disabled={busy === t.key} className="mt-4 rounded-sm bg-runtime px-4 py-2 font-mono text-[11px] uppercase text-primary-foreground disabled:opacity-50" onClick={() => use(t)}>{busy === t.key ? "Creating…" : "Use template"}</button> : null}
            </Panel>
          );
        })}
      </div>
    </AppShell>
  );
}
