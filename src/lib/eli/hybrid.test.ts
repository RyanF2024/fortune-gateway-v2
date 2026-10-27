import { expect, it } from "vitest";
import { hybridEvidence } from "./hybrid";
const id = "11111111-1111-4111-8111-111111111111";
const target = { id, name: "Private", target_kind: "NODE", status: "ACTIVE", readiness_status: "READY", readiness_checked_at: new Date(1000).toISOString(), model_id: "model" };
it("readiness alone does not prove privacy or authorisation", () => expect(hybridEvidence([target], [], [], 2000)[0]).toMatchObject({ readiness: "CONDITIONAL", privacy: "INSUFFICIENT EVIDENCE", policies: [] }));
it("stale readiness stays insufficient", () => expect(hybridEvidence([target], [], [], 100000)[0]?.readiness).toBe("INSUFFICIENT EVIDENCE"));
it("counts additional canonical attempts without inventing safe retries", () => expect(hybridEvidence([target], [{ id: "e", task_id: "t", attempt_number: 2, execution_target_id: id, dispatch_evidence: {} }], [], 2000)[0]).toMatchObject({ attempts: 1, retries: 1, privacy: "INSUFFICIENT EVIDENCE" }));
it("explicit recorded check remains historical evidence only", () => expect(hybridEvidence([target], [{ id: "e", task_id: "t", attempt_number: 1, execution_target_id: id, dispatch_evidence: { privacy_check: "PASS", data_contract: "SUPPLIED_MESSAGES_ONLY", policy_id: id, policy_version: 1 } }], [], 2000)[0]?.privacy).toBe("RECORDED CHECKS PASS"));
it("a naked PASS without its authoritative contract is insufficient", () => expect(hybridEvidence([target], [{ id: "e", task_id: "t", attempt_number: 1, execution_target_id: id, dispatch_evidence: { privacy_check: "PASS" } }], [], 2000)[0]?.privacy).toBe("INSUFFICIENT EVIDENCE"));