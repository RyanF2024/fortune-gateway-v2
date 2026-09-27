import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { AppShell } from "@/components/gateway/AppShell";
import { Panel } from "@/components/gateway/primitives";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/app/profile")({
  staticData: { sitemap: false },
  head: () => ({
    meta: [
      { title: "Profile — FORTUNE//GATEWAY" },
      { name: "description", content: "Your display name and avatar." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProfilePage,
});

const input = "w-full rounded-sm border border-border bg-void px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-primary";

function ProfilePage() {
  const [uid, setUid] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (!data.user) return;
      setUid(data.user.id);
      setEmail(data.user.email ?? "");
      const { data: p } = await supabase.from("profiles").select("display_name, avatar_url").eq("id", data.user.id).maybeSingle();
      if (p) {
        setName(p.display_name ?? "");
        setAvatar(p.avatar_url ?? "");
      } else {
        await supabase.from("profiles").insert({ id: data.user.id, email: data.user.email ?? null });
      }
    })();
  }, []);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!uid) return;
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .upsert({ id: uid, email, display_name: name.trim() || null, avatar_url: avatar.trim() || null, updated_at: new Date().toISOString() });
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: "Saved." });
    setBusy(false);
  }

  return (
    <AppShell live title="Profile" subtitle="Only what teammates need to recognise you.">
      <Panel className="max-w-lg">
        <form onSubmit={save} className="space-y-4">
          <div className="flex items-center gap-4">
            {avatar ? (
              <img src={avatar} alt="" className="h-14 w-14 rounded-sm border border-border object-cover" />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-sm border border-border bg-graphite font-mono text-lg">
                {(name || email || "?").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="font-mono text-xs text-muted-foreground">{email}</div>
          </div>
          <label className="block">
            <span className="mono-label">display name</span>
            <input className={input} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="block">
            <span className="mono-label">avatar image link (optional)</span>
            <input className={input} type="url" placeholder="https://…" value={avatar} onChange={(e) => setAvatar(e.target.value)} />
          </label>
          {msg && <p className={`text-sm ${msg.ok ? "text-verified" : "text-blocked"}`}>{msg.text}</p>}
          <button disabled={busy || !uid} className="rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50">Save profile</button>
        </form>
      </Panel>
    </AppShell>
  );
}
