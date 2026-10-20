import { FabricBlocked, rolloutEnabled, type DispatchScope } from "./dispatch-policy";

/** Syntax checks are NOT DNS/egress enforcement. Dispatch also requires an attested platform boundary. */
export function approvedEndpoint(raw: string, approvedOrigins: string[]): string {
  let u: URL;
  try { u = new URL(raw); } catch { throw new FabricBlocked("ENDPOINT_INVALID"); }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.username || u.password || u.hash || u.search || (u.port && u.port !== "443") ||
      !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host) || !host.includes(".") ||
      /^[\d.]+$/.test(host) || host.endsWith(".") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost") || host.endsWith(".test") ||
      host.includes("metadata") || host === "localhost" || /^(?:0x|\d+$)/.test(host) ||
      !["/v1", "/v1/"].includes(u.pathname) || !approvedOrigins.includes(u.origin)) throw new FabricBlocked("ENDPOINT_NOT_APPROVED");
  return `${u.origin}/v1`;
}
export function transportOrigins(env: Record<string,string|undefined>): string[] {
  try { const v: unknown = JSON.parse(env["EXECUTION_FABRIC_APPROVED_ORIGINS"] ?? "[]"); return Array.isArray(v) && v.every(x => typeof x === "string") ? v : []; } catch { return []; }
}
export function enforceEgressBoundary(env: Record<string,string|undefined>) {
  if (env["EXECUTION_FABRIC_EGRESS_VERIFIED"] !== "true") throw new FabricBlocked("EGRESS_BOUNDARY_UNVERIFIED");
}
/** The same four controls are checked at preparation and immediately before each local attempt. */
export function enforceDispatchControls(env: Record<string,string|undefined>, scope: DispatchScope, endpoint: string) {
  if (!rolloutEnabled(env, scope)) throw new FabricBlocked("FABRIC_DISPATCH_DISABLED");
  enforceEgressBoundary(env);
  return approvedEndpoint(endpoint, transportOrigins(env));
}