import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { StatusCapsule } from "./primitives";
import { supabase } from "@/integrations/supabase/client";
import { CommandPalette } from "./CommandPalette";
import { GatewayGuide } from "./GatewayGuide";

const NAV: { group: string; items: { label: string; to: string }[] }[] = [
  {
    group: "control",
    items: [
      { label: "Control Tower", to: "/app" },
      { label: "Setup wizard", to: "/app/setup" },
      { label: "Deployments", to: "/app/deployments" },
      { label: "Deployment wizard", to: "/app/deploy" },
    ],
  },
  {
    group: "registry",
    items: [
      { label: "Applications", to: "/app/applications" },
      { label: "Agents", to: "/app/agents" },
      { label: "Providers", to: "/app/providers" },
      { label: "Models", to: "/app/models" },
      { label: "Tools", to: "/app/tools" },
      { label: "Developer", to: "/app/developer" },
    ],
  },
  {
    group: "runtime",
    items: [{ label: "Runtime", to: "/app/runtime" }],
  },
  {
    group: "economics",
    items: [{ label: "Economics", to: "/app/economics" }],
  },
  {
    group: "intelligence",
    items: [
      { label: "Improve", to: "/app/improve" },
      { label: "Assure", to: "/app/assure" },
      { label: "Accept", to: "/app/accept" },
    ],
  },
  {
    group: "system",
    items: [
      { label: "Fabric", to: "/app/fabric" },
      { label: "Governance", to: "/app/governance" },
      { label: "Troubleshoot", to: "/app/troubleshoot" },
    ],
  },
  {
    group: "organisation",
    items: [
      { label: "Settings", to: "/app/settings" },
      { label: "Team & roles", to: "/app/team" },
      { label: "Audit log", to: "/app/audit" },
      { label: "Billing", to: "/app/billing" },
      { label: "Profile", to: "/app/profile" },
    ],
  },
  {
    group: "admin",
    items: [{ label: "Admin", to: "/app/admin" }],
  },
];

export function AppShell({
  title,
  subtitle,
  children,
  live = false,
}: {
  title: string;
  subtitle?: string;
  live?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-void">
      <CommandPalette />
      <GatewayGuide />
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-obsidian/95 px-4 py-3 backdrop-blur">
        <Link to="/" className="font-mono text-xs tracking-[0.22em] text-foreground">
          FORTUNE<span className="text-runtime">//</span>GATEWAY
        </Link>
        <div className="flex items-center gap-3">
          <button
            onClick={() => window.dispatchEvent(new Event("fg:open-palette"))}
            className="rounded-sm border border-border px-2 py-1 font-mono text-[11px] text-muted-foreground hover:text-foreground"
          >
            Search <kbd className="ml-1">Ctrl K</kbd>
          </button>
          <StatusCapsule tone="verified" pulse>
            system healthy
          </StatusCapsule>
          <button
            onClick={() => supabase.auth.signOut()}
            className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
          >
            Sign out
          </button>
        </div>
      </header>

      <div className="flex">
        <nav className="hidden w-52 shrink-0 border-r border-border px-3 py-5 lg:block">
          {NAV.map((g) => (
            <div key={g.group} className="mb-5">
              <div className="mono-label px-2 pb-2">{g.group}</div>
              {g.items.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  activeOptions={{ exact: item.to === "/app" }}
                  activeProps={{ className: "bg-graphite text-foreground border-l-runtime" }}
                  className="block border-l border-transparent px-2 py-1.5 font-mono text-[11px] tracking-[0.12em] text-muted-foreground uppercase transition-colors hover:text-foreground"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          ))}
        </nav>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-medium tracking-tight">{title}</h1>
              {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
            </div>
            {live ? (
              <span className="mono-label text-verified">live data</span>
            ) : (
              <span className="mono-label text-attention">demo environment</span>
            )}
          </div>

          <nav className="mb-6 flex gap-2 overflow-x-auto lg:hidden">
            {NAV.flatMap((g) => g.items).map((item) => (
              <Link
                key={item.to}
                to={item.to}
                activeOptions={{ exact: item.to === "/app" }}
                activeProps={{ className: "border-runtime text-runtime" }}
                className="shrink-0 rounded-sm border border-border px-2.5 py-1.5 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {children}
        </main>
      </div>
    </div>
  );
}
