import type { SignalTone } from "@/lib/gateway-data";
export function statusTone(s: string): SignalTone {
  if (s === "live" || s === "succeeded") return "verified";
  if (s === "failed") return "blocked";
  if (s === "paused") return "attention";
  return "runtime";
}
