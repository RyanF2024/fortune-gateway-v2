import { describe, expect, it } from "vitest";
import { blindOrder, reviewBlocker } from "./review";

const ok = { userId: "u", isDeveloper: true, proposer: "p", starter: "s", criteriaVersion: 1, experimentStatus: "COMPLETED" };
describe("replay fulfilment review", () => {
  it("the proposer cannot judge their own change", () => expect(reviewBlocker({ ...ok, userId: "p" })).not.toBeNull());
  it("the replay starter cannot judge it", () => expect(reviewBlocker({ ...ok, userId: "s" })).not.toBeNull());
  it("needs developer rights", () => expect(reviewBlocker({ ...ok, isDeveloper: false })).not.toBeNull());
  it("needs exact criteria and a finished replay", () => {
    expect(reviewBlocker({ ...ok, criteriaVersion: null })).not.toBeNull();
    expect(reviewBlocker({ ...ok, experimentStatus: "RUNNING" })).not.toBeNull();
  });
  it("an independent developer may judge", () => expect(reviewBlocker(ok)).toBeNull());
  it("blind order is stable and both orders occur", () => {
    expect(blindOrder("e", "t1")).toEqual(blindOrder("e", "t1"));
    const orders = new Set(Array.from({ length: 20 }, (_, i) => blindOrder("e", `t${i}`)[0]));
    expect(orders.size).toBe(2);
  });
});
