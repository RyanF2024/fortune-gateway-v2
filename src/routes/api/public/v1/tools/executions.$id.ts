import { createFileRoute } from "@tanstack/react-router";
import { handleGetToolExecution } from "@/lib/runtime/tools.server";

export const Route = createFileRoute("/api/public/v1/tools/executions/$id")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      GET: async ({ request, params }) => handleGetToolExecution(request, params.id),
    },
  },
});
