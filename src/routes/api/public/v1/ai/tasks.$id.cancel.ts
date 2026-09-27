import { createFileRoute } from "@tanstack/react-router";
import { handleCancelTask } from "@/lib/runtime/generate.server";

// Cancel a running task; the executing request notices within ~2s and stops.
export const Route = createFileRoute("/api/public/v1/ai/tasks/$id/cancel")({
  staticData: { sitemap: false },
  server: { handlers: { POST: ({ request, params }) => handleCancelTask(request, params.id) } },
});
