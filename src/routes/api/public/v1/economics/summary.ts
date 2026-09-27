import { createFileRoute } from "@tanstack/react-router";
import { handleEconomicsSummary } from "@/lib/runtime/economics-api.server";

// Read-only Economics summary, scoped to the calling API key.
export const Route = createFileRoute("/api/public/v1/economics/summary")({
  staticData: { sitemap: false },
  server: { handlers: { GET: ({ request }) => handleEconomicsSummary(request) } },
});
