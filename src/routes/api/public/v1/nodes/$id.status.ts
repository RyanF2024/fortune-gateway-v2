import { createFileRoute } from "@tanstack/react-router";
import { handleNodeStatus } from "@/lib/runtime/fabric-api.server";

// Public Intelligence Fabric endpoint: callers authenticate with a Gateway API key inside the handler.
export const Route = createFileRoute("/api/public/v1/nodes/$id/status")({
  staticData: { sitemap: false },
  server: { handlers: { GET: ({ request, params }) => handleNodeStatus(request, params.id) } },
});
