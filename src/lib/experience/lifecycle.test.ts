import { describe, expect, it } from "vitest";
import { compareLifecycle, fingerprint, makeLifecycle, SPEC_TTL_MS } from "./lifecycle";

const deps = { run: { status: "COMPLETED" }, attempts: [1], outcomes: [], assure: { decision: null }, accept: { reason: "x" } };

describe("spec lifecycle", () => {
  it("fingerprints ignore key order", () => expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 })));
  it("is current when evidence is unchanged and within 15 minutes", () => {
    const l = makeLifecycle(deps, 0);
    expect(compareLifecycle(l, makeLifecycle(deps, 1).fingerprints, SPEC_TTL_MS - 1).state).toBe("CURRENT");
  });
  it("expires after 15 minutes", () => {
    const l = makeLifecycle(deps, 0);
    expect(compareLifecycle(l, l.fingerprints, SPEC_TTL_MS).state).toBe("EXPIRED");
  });
  it("names the changed dependency, e.g. a new assurance decision", () => {
    const l = makeLifecycle(deps, 0);
    const live = makeLifecycle({ ...deps, assure: { decision: "d1" } }, 0).fingerprints;
    expect(compareLifecycle(l, live, 0)).toEqual({ state: "STALE", changed: ["assure"] });
  });
  it("is unverified, not current, when live evidence cannot be read", () => {
    expect(compareLifecycle(makeLifecycle(deps, 0), null, 0).state).toBe("UNVERIFIED");
  });
});
