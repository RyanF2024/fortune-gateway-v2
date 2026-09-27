import { createFileRoute } from "@tanstack/react-router";
import { handleStream } from "@/lib/runtime/generate.server";

// Public streaming endpoint (SSE): callers authenticate with a Gateway API key inside the handler.
export const Route = createFileRoute("/api/public/v1/ai/stream")({
  staticData: { sitemap: false },
  server: { handlers: { POST: ({ request }) => handleStream(request) } },
});
