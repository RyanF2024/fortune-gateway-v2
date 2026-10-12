import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";

export const Route = createFileRoute("/auth")({
  staticData: { sitemap: false },
  head: () => ({
    links: [{ rel: "canonical", href: "https://fortune-gateway-app.lovable.app/auth" }],
    meta: [
      { title: "Sign in — FORTUNE//GATEWAY" },
      { name: "description", content: "Sign in or create an account to access the FORTUNE//GATEWAY control plane." },
      { property: "og:title", content: "Sign in — FORTUNE//GATEWAY" },
      { property: "og:description", content: "Access the AI execution and assurance control plane." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://fortune-gateway-app.lovable.app/auth" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const go = () => {
      const next = sessionStorage.getItem("fg:next");
      sessionStorage.removeItem("fg:next");
      navigate({ to: next === "/portal" ? "/portal" : "/app" });
    };
    if (new URLSearchParams(window.location.search).get("next") === "portal") sessionStorage.setItem("fg:next", "/portal");
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) go();
    });
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) go();
    });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}/app` },
      });
      if (error) setError(error.message);
      else if (!data.session) setNotice("Check your inbox to confirm your email, then sign in.");
    }
    setBusy(false);
  }

  async function google() {
    setError(null);
    const res = await lovable.auth.signInWithOAuth("google", { redirect_uri: `${window.location.origin}/auth` });
    if (res && "error" in res && res.error) setError(String((res.error as Error).message ?? res.error));
  }

  const input =
    "w-full rounded-sm border border-border bg-void px-3 py-2 font-mono text-sm text-foreground outline-none focus:border-primary";

  return (
    <div className="grid-field flex min-h-screen items-center justify-center bg-void px-4">
      <div className="panel w-full max-w-sm p-6">
        <Link to="/" className="font-mono text-xs tracking-[0.22em] text-foreground">
          FORTUNE<span className="text-runtime">//</span>GATEWAY
        </Link>
        <h1 className="mt-6 text-xl font-semibold text-foreground">
          {mode === "signin" ? "Sign in to the control plane" : "Create your account"}
        </h1>
        <form onSubmit={submit} className="mt-5 space-y-3">
          <label className="block">
            <span className="mono-label">email</span>
            <input className={input} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block">
            <span className="mono-label">password</span>
            <input className={input} type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p className="text-sm text-blocked">{error}</p>}
          {notice && <p className="text-sm text-verified">{notice}</p>}
          <button
            disabled={busy}
            className="w-full rounded-sm bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {busy ? "Working…" : mode === "signin" ? "Sign in" : "Sign up"}
          </button>
        </form>
        <button
          onClick={google}
          className="mt-3 w-full rounded-sm border border-border px-4 py-2 text-sm text-foreground hover:bg-secondary"
        >
          Continue with Google
        </button>
        <button
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
          className="mt-4 w-full text-center text-xs text-muted-foreground hover:text-foreground"
        >
          {mode === "signin" ? "No account? Create one" : "Have an account? Sign in"}
        </button>
        <Link to="/start" className="mt-2 block text-center text-xs text-runtime hover:underline">
          Setting up a new organisation? Start here →
        </Link>
      </div>
    </div>
  );
}
