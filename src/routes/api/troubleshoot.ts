import { createFileRoute } from "@tanstack/react-router";
import { handleTroubleshoot } from "@/lib/troubleshoot.server";

export const Route = createFileRoute("/api/troubleshoot")({
  server: { handlers: { POST: ({ request }) => handleTroubleshoot(request) } },
});
