import { useRouterState } from "@tanstack/react-router";
import { useState } from "react";

// Deterministic, page-aware guidance. AI guidance can be layered on later.
const GUIDE: [string, string][] = [
  ["/app/providers", "You're configuring model providers. Keys are stored securely and only the last 4 characters are ever shown."],
  ["/app/applications", "Applications are the execution boundary for your AI systems. Each lives in one environment."],
  ["/app/agents", "Agents define controlled AI behaviours inside an application. Their contract sets what they may and may not do."],
  ["/app/models", "Models are the specific provider models your organisation allows, with their costs per million tokens."],
  ["/app/developer", "Grab IDs and create API keys here. Keys are shown once — store them straight away."],
  ["/app/billing", "Platform fees and AI provider costs are always shown separately."],
  ["/app/settings", "Organisation-wide settings. What you can change depends on your role."],
  ["/app/team", "Invite people who already have an account and give them the least role they need."],
  ["/app/audit", "Every change is recorded here and can't be edited."],
  ["/app/admin", "Platform administration. Read-only for organisations in Phase 1."],
  ["/app/setup", "Walk through organisation, provider and gateway setup step by step."],
  ["/app", "Control Tower: the state of your whole AI fabric at a glance. Press Ctrl+K to jump anywhere."],
];

export function GatewayGuide() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  const text = GUIDE.find(([p]) => path === p || path.startsWith(p + "/"))?.[1] ?? GUIDE[GUIDE.length - 1]![1];
  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
      {open && (
        <div className="panel w-72 p-4" role="note">
          <div className="rule-heading text-runtime">gateway guide</div>
          <p className="mt-2 text-sm text-muted-foreground">{text}</p>
        </div>
      )}
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="rounded-sm border border-runtime/60 bg-obsidian px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-runtime">
        {open ? "Close guide" : "Guide"}
      </button>
    </div>
  );
}
