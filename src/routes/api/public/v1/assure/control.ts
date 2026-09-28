import { createFileRoute } from "@tanstack/react-router";
import { handleAssureControl } from "@/lib/runtime/assure-api.server";

// Read-only assurance control room (agents, pending changes, verdicts, rollouts, open incidents), scoped to the calling API key.
export const Route = createFileRoute("/api/public/v1/assure/control")({
  staticData: { sitemap: false },
  server: { handlers: { GET: ({ request }) => handleAssureControl(request) } },
});
