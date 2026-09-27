import { createFileRoute } from "@tanstack/react-router";
import { handleGetTask } from "@/lib/runtime/generate.server";

// Task status lookup, scoped to the calling API key's organisation.
export const Route = createFileRoute("/api/public/v1/ai/tasks/$id")({
  staticData: { sitemap: false },
  server: { handlers: { GET: ({ request, params }) => handleGetTask(request, params.id) } },
});
