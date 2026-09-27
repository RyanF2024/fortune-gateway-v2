import { createFileRoute } from "@tanstack/react-router";
import { handleFeedback } from "@/lib/runtime/feedback-api.server";

// Run feedback (thumbs up/down, corrected answer), authenticated by API key.
export const Route = createFileRoute("/api/public/v1/feedback")({
  staticData: { sitemap: false },
  server: { handlers: { POST: ({ request }) => handleFeedback(request) } },
});
