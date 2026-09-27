import { createFileRoute } from "@tanstack/react-router";
import { handleToolExecute } from "@/lib/runtime/tools.server";

// Public runtime endpoint: callers authenticate with a Gateway API key inside the handler.
export const Route = createFileRoute("/api/public/v1/tools/execute")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          return await handleToolExecute(request);
        } catch (e) {
          const traceId = `trace_${crypto.randomUUID().replace(/-/g, "")}`;
          console.error("[tools/execute] unhandled error", traceId, e);
          return Response.json({ object: "error", error: { code: "INTERNAL_ERROR", message: "The Gateway hit an unexpected error.", retryable: true }, trace_id: traceId }, { status: 500, headers: { "X-Trace-Id": traceId } });
        }
      },
    },
  },
});
