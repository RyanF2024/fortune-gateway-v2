import { createFileRoute } from "@tanstack/react-router";

// Scheduled ASSURE drift checks. Called by the database scheduler with a token stored only in the database (cron_tokens).
export const Route = createFileRoute("/api/public/cron/assure-monitor")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = /^Bearer ([^\s,]+)$/.exec(request.headers.get("authorization") ?? "")?.[1];
        if (!token) return new Response("Unauthorized", { status: 401 });
        const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
        const { data } = await db.from("cron_tokens").select("token").eq("name", "assure_monitor").maybeSingle();
        const { createHash, timingSafeEqual } = await import("node:crypto");
        const h = (s: string) => createHash("sha256").update(s).digest();
        if (!data?.token || !timingSafeEqual(h(token), h(data.token))) return new Response("Unauthorized", { status: 401 });
        const { monitorTick } = await import("@/lib/assure/monitor.server");
        const checked = await monitorTick(db);
        return Response.json({ checked });
      },
    },
  },
});
