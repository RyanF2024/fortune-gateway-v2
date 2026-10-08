import { createFileRoute } from "@tanstack/react-router";
import { handleNodeRegister } from "@/lib/runtime/fabric-api.server";

// Public Intelligence Fabric endpoint: callers authenticate with a Gateway API key inside the handler.
export const Route = createFileRoute("/api/public/v1/nodes/register")({
  staticData: { sitemap: false },
  server: { handlers: { POST: ({ request }) => handleNodeRegister(request) } },
});
