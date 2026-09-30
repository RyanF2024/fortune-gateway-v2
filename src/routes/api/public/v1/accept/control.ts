import { createFileRoute } from "@tanstack/react-router";
import { handleAcceptControl } from "@/lib/runtime/accept-api.server";

// Read-only acceptance control room (per-agent requests, permits, limits), scoped to the calling API key.
export const Route = createFileRoute("/api/public/v1/accept/control")({
  staticData: { sitemap: false },
  server: { handlers: { GET: ({ request }) => handleAcceptControl(request) } },
});
