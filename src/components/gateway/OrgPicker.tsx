import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { inputCls } from "@/lib/registry";

export function OrgPicker({
  orgs,
  orgId,
  setOrgId,
  role,
}: {
  orgs: { id: string; name: string }[];
  orgId: string;
  setOrgId: (id: string) => void;
  role?: string | undefined;
}) {
  if (!orgs.length) return null;
  return (
    <div className="flex items-center gap-2">
      <select className={inputCls + " py-1 text-xs"} value={orgId} onChange={(e) => setOrgId(e.target.value)} aria-label="Organisation">
        {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      {role && <span className="mono-label hidden sm:inline">{role}</span>}
    </div>
  );
}

export function NoOrg({ loading }: { loading: boolean }): ReactNode {
  if (loading) return <p className="mono-label">loading…</p>;
  return (
    <p className="text-sm text-muted-foreground">
      You're not in an organisation yet. <Link to="/app/team" className="text-runtime underline">Create one on Team & roles</Link>.
    </p>
  );
}

export function ReadOnlyNote() {
  return <p className="font-mono text-[11px] text-muted-foreground">Your role can view but not change this. Developers and above can edit.</p>;
}
