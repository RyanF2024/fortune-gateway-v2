import { createFileRoute } from "@tanstack/react-router";
import { handleGenerate } from "@/lib/runtime/generate.server";

// Public runtime endpoint: callers authenticate with a Gateway API key inside the handler.
export const Route = createFileRoute("/api/public/v1/ai/generate")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          return await handleGenerate(request);
        } catch (e) {
          // Never let an unexpected failure become an opaque 500 page: log it and return the API's error shape.
          const traceId = `trace_${crypto.randomUUID().replace(/-/g, "")}`;
          console.error("[ai/generate] unhandled error", traceId, e);
          return Response.json(
            { object: "error", error: { code: "INTERNAL_ERROR", message: "The Gateway hit an unexpected error. Quote the trace id when reporting it." }, trace_id: traceId },
            { status: 500, headers: { "X-Trace-Id": traceId } },
          );
        }
      },
    },
  },
});
