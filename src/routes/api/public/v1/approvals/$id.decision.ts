import { createFileRoute } from "@tanstack/react-router";
import { handleApprovalDecision } from "@/lib/runtime/tools.server";

// Build 13.4: a tenant supervisor's signed decision on a pending tool call. The handler authenticates the
// product backend's API key and verifies the signed assertion; no Gateway admin session is involved.
export const Route = createFileRoute("/api/public/v1/approvals/$id/decision")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        try {
          return await handleApprovalDecision(request, params.id);
        } catch (e) {
          const traceId = `trace_${crypto.randomUUID().replace(/-/g, "")}`;
          console.error("[approvals/decision] unhandled error", traceId, e);
          return Response.json({ object: "error", error: { code: "INTERNAL_ERROR", message: "The Gateway hit an unexpected error.", retryable: true }, trace_id: traceId }, { status: 500, headers: { "X-Trace-Id": traceId } });
        }
      },
    },
  },
});
