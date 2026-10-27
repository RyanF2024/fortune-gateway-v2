import { beforeEach, expect, it, vi } from "vitest";
const sdk = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("@lovable.dev/ai-gateway", () => ({ generateResponse: sdk.generate, GatewayError: class extends Error {} }));
import { runSafeManaged } from "./managed-safe.server";
const input = { model: "openai/gpt-6-astra", messages: [{ role: "user" as const, content: "OK" }], maxOutput: 8, effort: "low" as const, signal: new AbortController().signal, runId: "test" };
beforeEach(() => { vi.clearAllMocks(); });
it("sends the enforced output cap with zero hidden transport retries", async () => {
 sdk.generate.mockResolvedValue({ status: "completed", usage: { input_tokens: 2, output_tokens: 1 }, output: [{ type: "message", content: [{ type: "output_text", text: "OK" }] }] });
 expect(await runSafeManaged(input)).toMatchObject({ ok: true, outputTokens: 1 });
 expect(sdk.generate).toHaveBeenCalledWith(expect.objectContaining({ max_output_tokens: 8, model: "openai/gpt-6-astra" }), expect.objectContaining({ maxRetries: 0 }));
});
it("missing completion is never success", async () => { sdk.generate.mockResolvedValue({ status: "incomplete", output: [] }); expect(await runSafeManaged(input)).toMatchObject({ ok: false, code: "DISPATCH_OUTCOME_UNCERTAIN" }); });
it("network uncertainty does not replay", async () => { sdk.generate.mockRejectedValue(new Error("network")); expect(await runSafeManaged(input)).toMatchObject({ ok: false, retryable: false }); expect(sdk.generate).toHaveBeenCalledTimes(1); });
it("usage above enforced ceiling is uncertain", async () => { sdk.generate.mockResolvedValue({ status: "completed", usage: { input_tokens: 2, output_tokens: 9 }, output: [] }); expect(await runSafeManaged(input)).toMatchObject({ ok: false }); });