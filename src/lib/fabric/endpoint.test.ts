import { describe, expect, it } from "vitest";
import { approvedEndpoint, enforceDispatchControls } from "./endpoint";
import { runLocalAdapter } from "./openai-adapter.server";

const scope = { org: "org", app: "app", agent: "agent" };
const endpoint = "https://inference.example.com/v1";
const enabled = { EXECUTION_FABRIC_DISPATCH: "true", EXECUTION_FABRIC_ALLOWLIST: JSON.stringify([scope]), EXECUTION_FABRIC_EGRESS_VERIFIED: "true", EXECUTION_FABRIC_APPROVED_ORIGINS: JSON.stringify(["https://inference.example.com"]) };
describe("four independent dispatch controls", () => {
  it("permits the approved address only with all controls satisfied", () => expect(enforceDispatchControls(enabled, scope, endpoint)).toBe(endpoint));
  it.each(Object.keys(enabled))("blocks without %s", key => {
    const env: Record<string,string|undefined> = { ...enabled }; delete env[key];
    expect(() => enforceDispatchControls(env, scope, endpoint)).toThrow();
  });
  it.each(["org", "app", "agent"])("blocks a different %s in the allowlist", key => {
    expect(() => enforceDispatchControls({ ...enabled, EXECUTION_FABRIC_ALLOWLIST: JSON.stringify([{ ...scope, [key]: "outsider" }]) }, scope, endpoint)).toThrow();
  });
  it.each(["false", "TRUE", "1"])("requires exact true, not %s", value => {
    expect(() => enforceDispatchControls({ ...enabled, EXECUTION_FABRIC_DISPATCH: value }, scope, endpoint)).toThrow();
    expect(() => enforceDispatchControls({ ...enabled, EXECUTION_FABRIC_EGRESS_VERIFIED: value }, scope, endpoint)).toThrow();
  });
  it.each(["https://other.example.com/v1", "https://inference.example.com.evil.com/v1", "http://inference.example.com/v1", "https://127.0.0.1/v1", "https://metadata.example.com/v1", "https://user:pass@inference.example.com/v1", "https://inference.example.com:8443/v1", "https://inference.example.com/v1?redirect=evil"])("refuses unapproved or unsafe address %s", raw => expect(() => approvedEndpoint(raw, ["https://inference.example.com"])).toThrow());
  it("never contacts an unapproved address", async () => {
    let calls = 0;
    const result = await runLocalAdapter({ endpoint: "https://other.example.com/v1", origins: ["https://inference.example.com"], secret: "test-only", model: "test", messages: [{ role: "user", content: "hello" }], maxOutput: 8, signal: new AbortController().signal }, async () => { calls++; return new Response(); });
    expect(result.ok).toBe(false); expect(calls).toBe(0);
  });
  it("rejects redirects without following them", async () => {
    let calls = 0;
    const result = await runLocalAdapter({ endpoint, origins: ["https://inference.example.com"], secret: "test-only", model: "test", messages: [{ role: "user", content: "hello" }], maxOutput: 8, signal: new AbortController().signal }, async (_url, init) => { calls++; expect(init?.redirect).toBe("manual"); return new Response(null, { status: 302, headers: { Location: "https://other.example.com" } }); });
    expect(result.ok).toBe(false); expect(calls).toBe(1);
  });
});