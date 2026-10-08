import { createFileRoute } from "@tanstack/react-router";
import { handleNodeHeartbeat } from "@/lib/runtime/fabric-api.server";

// Public Intelligence Fabric endpoint: callers authenticate with a Gateway API key inside the handler.
export const Route = createFileRoute("/api/public/v1/nodes/$id/heartbeat")({
  staticData: { sitemap: false },
  server: { handlers: { POST: ({ request, params }) => handleNodeHeartbeat(request, params.id) } },
});
