import { createFileRoute } from "@tanstack/react-router";
import { handleNodeCapabilities } from "@/lib/runtime/fabric-api.server";

// Public Intelligence Fabric endpoint: callers authenticate with a Gateway API key inside the handler.
export const Route = createFileRoute("/api/public/v1/nodes/$id/capabilities")({
  staticData: { sitemap: false },
  server: { handlers: { GET: ({ request, params }) => handleNodeCapabilities(request, params.id) } },
});
