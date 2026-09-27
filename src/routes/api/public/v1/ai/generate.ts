import { createFileRoute } from "@tanstack/react-router";
import { handleGenerate } from "@/lib/runtime/generate.server";

// Public runtime endpoint: callers authenticate with a Gateway API key inside the handler.
export const Route = createFileRoute("/api/public/v1/ai/generate")({
  staticData: { sitemap: false },
  server: { handlers: { POST: ({ request }) => handleGenerate(request) } },
});
