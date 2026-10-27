import { decisionMatrixBlockSchema, type DecisionMatrixBlock } from "./contracts";

type VersionEvidence = {
  id: string;
  version_number: number;
  decision?: { id: string; verdict: string; kind: string; created_at: string } | undefined;
};

/** Projects recorded evidence only; it never calculates release eligibility or outcome success. */
export function buildVersionEvaluationMatrix(versions: VersionEvidence[], evidenceAvailable: boolean): DecisionMatrixBlock | null {
  if (!versions.length) return null;
  const bounded = versions.slice(0, 12);
  return decisionMatrixBlockSchema.parse({
    kind: "decisionMatrix", blockVersion: 1, title: "Version evaluation matrix",
    options: bounded.map((version, i) => ({ key: `version_${i}`, label: `v${version.version_number}` })),
    criteria: [
      { key: "assurance", label: "Recorded ASSURE verdict", description: "Existing version-bound assurance decision, not live permission.", critical: true },
      { key: "outcomes", label: "Verified run outcomes", description: "Requires canonical outcome evidence for this exact version.", critical: true },
      { key: "release", label: "Current release eligibility", description: "Independent policy, ACCEPT, permit and deployment checks remain required.", critical: true },
    ],
    cells: bounded.flatMap((version, i) => {
      const decision = evidenceAvailable ? version.decision : undefined;
      const conclusive = decision && decision.kind !== "GRANDFATHERED" && ["APPROVE", "BLOCK", "REJECT"].includes(decision.verdict);
      return [
        { optionKey: `version_${i}`, criterionKey: "assurance", result: conclusive ? decision.verdict === "APPROVE" ? "PASS" : "FAIL" : "UNKNOWN",
          note: decision ? `${decision.kind}: ${decision.verdict}. Recorded ${decision.created_at}.` : evidenceAvailable ? "No version-bound assurance decision recorded." : "Assurance evidence is loading or unavailable.",
          evidence: decision ? [{ label: "ASSURE decision", state: "VERIFIED", note: "Recorded decision only; not proof of run fulfilment or current release authority.", ref: `/app/assure/decisions/${decision.id}` }] : [] },
        { optionKey: `version_${i}`, criterionKey: "outcomes", result: "UNKNOWN", note: "Outcome evidence is not loaded in this version comparison; an ASSURE verdict is not outcome success.", evidence: [] },
        { optionKey: `version_${i}`, criterionKey: "release", result: "UNKNOWN", note: "Current release eligibility has not been independently checked by this display.", evidence: [] },
      ];
    }),
  });
}