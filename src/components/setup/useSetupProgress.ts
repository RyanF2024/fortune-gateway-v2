import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { DEFAULTS, LAST_STEP, type SetupConfig } from "./config";

export type SaveState = "idle" | "saving" | "saved" | "error";
type Progress = { config: SetupConfig; step: number; launched: boolean };

/** Loads the signed-in user's wizard progress and autosaves changes (debounced, skipping the initial load). */
export function useSetupProgress() {
  const [progress, setProgress] = useState<Progress>({ config: DEFAULTS, step: 0, launched: false });
  const [userId, setUserId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const dirty = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      // Session is already in local storage under the auth gate — no network round-trip needed.
      const { data: s } = await supabase.auth.getSession();
      const uid = s.session?.user.id ?? null;
      if (uid) {
        const { data } = await supabase.from("setup_wizard_progress").select("config, step, launched").eq("user_id", uid).maybeSingle();
        if (alive && data) setProgress({ config: { ...DEFAULTS, ...((data.config as Partial<SetupConfig>) ?? {}) }, step: Math.min(Math.max(data.step, 0), LAST_STEP), launched: data.launched });
      }
      if (alive) { setUserId(uid); setLoaded(true); }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!loaded || !userId || !dirty.current) return;
    setSaveState("saving");
    const t = setTimeout(async () => {
      const { error } = await supabase.from("setup_wizard_progress").upsert({ user_id: userId, config: progress.config as never, step: progress.step, launched: progress.launched, updated_at: new Date().toISOString() });
      setSaveState(error ? "error" : "saved");
    }, 600);
    return () => clearTimeout(t);
  }, [progress, loaded, userId]);

  const update = (fn: (p: Progress) => Progress) => { dirty.current = true; setProgress(fn); };
  return { ...progress, userId, loaded, saveState, update };
}
