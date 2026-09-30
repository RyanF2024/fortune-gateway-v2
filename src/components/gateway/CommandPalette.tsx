import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentOrg } from "@/lib/registry";

type Item = { label: string; hint: string; to: string; params?: Record<string, string> };

const COMMANDS: Item[] = [
  { label: "Home — plan new work", hint: "page", to: "/app" },
  { label: "Work history", hint: "page", to: "/app/history" },
  { label: "Playbooks", hint: "page", to: "/app/playbooks" },
  { label: "Setup wizard", hint: "page", to: "/app/setup" },
  { label: "Deployments", hint: "page", to: "/app/deployments" },
  { label: "Deployment wizard", hint: "page", to: "/app/deploy" },
  { label: "Gateway Fabric", hint: "page", to: "/app/fabric" },
  { label: "Troubleshoot", hint: "page", to: "/app/troubleshoot" },
  { label: "Improve control room", hint: "page", to: "/app/control-room" },
  { label: "Assurance control room", hint: "page", to: "/app/assure/control" },
  { label: "Applications", hint: "page", to: "/app/applications" },
  { label: "Agents", hint: "page", to: "/app/agents" },
  { label: "Models", hint: "page", to: "/app/models" },
  { label: "Providers", hint: "page", to: "/app/providers" },
  { label: "Organisation", hint: "page", to: "/app/settings" },
  { label: "API Keys", hint: "page", to: "/app/developer" },
  { label: "Billing", hint: "page", to: "/app/billing" },
  { label: "Audit", hint: "page", to: "/app/audit" },
  { label: "Open Developer Console", hint: "page", to: "/app/developer" },
  { label: "Create Application", hint: "action", to: "/app/applications" },
  { label: "Create Agent", hint: "action", to: "/app/agents" },
  { label: "Connect Provider", hint: "action", to: "/app/providers" },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { orgId } = useCurrentOrg();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("fg:open-palette", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("fg:open-palette", onOpen); };
  }, []);
  useEffect(() => { if (open) { setQ(""); setSel(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);

  // Entity search runs as the signed-in user, so RLS limits results to what they may see.
  const term = q.trim();
  const entities = useQuery({
    queryKey: ["palette", orgId, term],
    enabled: open && !!orgId && term.length >= 2,
    queryFn: async () => {
      const like = `%${term.replace(/[%_,()]/g, "")}%`;
      const [a, g, p, m] = await Promise.all([
        supabase.from("applications").select("id, name").eq("organization_id", orgId).ilike("name", like).limit(5),
        supabase.from("agents").select("id, name").eq("organization_id", orgId).ilike("name", like).limit(5),
        supabase.from("providers").select("id, name, provider").eq("organisation_id", orgId).ilike("name", like).limit(5),
        supabase.from("models").select("id, name").eq("organization_id", orgId).ilike("name", like).limit(5),
      ]);
      const out: Item[] = [];
      (a.data ?? []).forEach((x) => out.push({ label: x.name, hint: "application", to: "/app/applications/$id", params: { id: x.id } }));
      (g.data ?? []).forEach((x) => out.push({ label: x.name, hint: "agent", to: "/app/agents/$id", params: { id: x.id } }));
      (p.data ?? []).forEach((x) => out.push({ label: x.name ?? x.provider, hint: "provider", to: "/app/providers" }));
      (m.data ?? []).forEach((x) => out.push({ label: x.name, hint: "model", to: "/app/models" }));
      return out;
    },
  });

  const items = useMemo(() => {
    const t = term.toLowerCase();
    return [...COMMANDS.filter((c) => !t || c.label.toLowerCase().includes(t)), ...(entities.data ?? [])];
  }, [term, entities.data]);

  function go(it: Item | undefined) {
    if (!it) return;
    setOpen(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    navigate({ to: it.to as any, params: it.params as any });
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-void/80 px-4 pt-[12vh]" onClick={() => setOpen(false)} role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="panel w-full max-w-lg overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <input
          ref={input}
          value={q}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, items.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            if (e.key === "Enter") go(items[sel]);
          }}
          placeholder="Search pages, applications, agents, providers, models…"
          className="w-full border-b border-border bg-transparent px-4 py-3 text-sm outline-none"
        />
        <ul className="max-h-80 overflow-y-auto py-1">
          {items.map((it, i) => (
            <li key={it.hint + it.label + i}>
              <button onMouseEnter={() => setSel(i)} onClick={() => go(it)}
                className={`flex w-full items-center justify-between px-4 py-2 text-left text-sm ${i === sel ? "bg-graphite" : ""}`}>
                <span>{it.label}</span><span className="mono-label">{it.hint}</span>
              </button>
            </li>
          ))}
          {!items.length && <li className="px-4 py-3 text-sm text-muted-foreground">{entities.isFetching ? "Searching…" : "No matches."}</li>}
        </ul>
      </div>
    </div>
  );
}
