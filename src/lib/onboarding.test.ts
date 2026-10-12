import { describe, expect, it } from "vitest";
import { fitChangeToLimit, type OnboardChange } from "./onboarding";

const base: OnboardChange = { agentIndex: 0, changeClass: "PROMPT", riskClass: "LOW", mode: "CANARY", traffic: 20, justification: "x", newInstructions: "y" };

describe("first change must fit the agent's limits", () => {
  it("refuses traffic above the agent's maximum", () => {
    expect(fitChangeToLimit({ ...base, traffic: 30 }, { maxTraffic: 25, modes: ["CANARY"], permitsPerDay: 5 })).toMatch(/25%/);
  });
  it("refuses a go-live mode the agent doesn't allow", () => {
    expect(fitChangeToLimit({ ...base, mode: "FULL" }, { maxTraffic: 100, modes: ["SHADOW", "CANARY"], permitsPerDay: 5 })).toMatch(/full/);
  });
  it("accepts a change at exactly the limit", () => {
    expect(fitChangeToLimit({ ...base, traffic: 25 }, { maxTraffic: 25, modes: ["CANARY"], permitsPerDay: 5 })).toBeNull();
  });
});
