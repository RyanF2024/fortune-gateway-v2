import { describe, expect, it } from "vitest";
import { hybridSafetySchema, destinationAllowed, failureAction, exposureReservation, remainingDeadline, canResumeAfterOutput } from "./hybrid-safety";
const id = "11111111-1111-4111-8111-111111111111";
const safety = hybridSafetySchema.parse({ version: 1, input_contract: "SUPPLIED_MESSAGES_ONLY", data_target_ids: [id], allow_external_transfer: false, max_attempts: 1, max_fallbacks: 0, deadline_ms: 5000 });
describe("hybrid safety boundaries", () => {
  it("local-only never sends to managed even with transfer permission", () => expect(destinationAllowed({ ...safety, allow_external_transfer: true }, "LOCAL_ONLY", { id, kind: "MANAGED" })).toBe(false));
  it("cloud requires explicit data transfer authority", () => expect(destinationAllowed(safety, "LOCAL_PREFERRED", { id, kind: "MANAGED" })).toBe(false));
  it("another destination cannot receive messages", () => expect(destinationAllowed(safety, "LOCAL_ONLY", { id: "other", kind: "NODE" })).toBe(false));
  it("explicit managed permission allows only its approved destination", () => expect(destinationAllowed({ ...safety, allow_external_transfer: true }, "MANAGED_ONLY", { id, kind: "MANAGED" })).toBe(true));
  it("unknown error cannot trigger fallback", () => expect(failureAction("UNRECOGNISED", false)).toBe("stop"));
  it("retry hint cannot override uncertain completion", () => expect(failureAction("DISPATCH_OUTCOME_UNCERTAIN", true)).toBe("stop"));
  it("single-attempt contract rejects automatic retries", () => expect(hybridSafetySchema.safeParse({ ...safety, max_attempts: 2 }).success).toBe(false));
  it("no-fallback contract rejects transitions", () => expect(hybridSafetySchema.safeParse({ ...safety, max_fallbacks: 1 }).success).toBe(false));
  it("unknown rates cannot reserve zero", () => expect(exposureReservation({ input: null, output: 2 }, 4096, 8)).toBeNull());
  it("invalid rates refuse exposure", () => expect(exposureReservation({ input: -1, output: Infinity }, 4096, 8)).toBeNull());
  it("reserves the whole input ceiling plus output limit", () => expect(exposureReservation({ input: 1, output: 2 }, 4096, 8)).toBe(0.004112));
  it("expired absolute deadline has no time remaining", () => expect(remainingDeadline(5000, 5001)).toBe(0));
  it("delivered output prevents a restarted stream", () => expect(canResumeAfterOutput(true)).toBe(false));
});