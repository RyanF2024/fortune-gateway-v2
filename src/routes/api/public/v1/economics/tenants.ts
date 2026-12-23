import { createFileRoute } from "@tanstack/react-router";
import { handleTenantEconomics } from "@/lib/runtime/economics-api.server";

// Read-only per-tenant usage and budget state, scoped to the calling API key.
export const Route = createFileRoute("/api/public/v1/economics/tenants")({
  staticData: { sitemap: false },
  server: { handlers: { GET: ({ request }) => handleTenantEconomics(request) } },
});
