/** Blind order for paired fulfilment review: deterministic per item, independent of arm names. */
export function blindOrder(experimentId: string, taskId: string): ["BASELINE", "CANDIDATE"] | ["CANDIDATE", "BASELINE"] {
  let h = 2166136261;
  for (const ch of `${experimentId}:${taskId}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0) % 2 === 0 ? ["BASELINE", "CANDIDATE"] : ["CANDIDATE", "BASELINE"];
}

/** Who may judge: DEVELOPER+, never the proposer or the person who started the replay. */
export function reviewBlocker(p: { userId: string; isDeveloper: boolean; proposer: string; starter: string; criteriaVersion: number | null; experimentStatus: string }): string | null {
  if (!p.isDeveloper) return "You need developer rights to review answers.";
  if (p.criteriaVersion === null) return "This candidate has no exact outcome criteria, so answers can't be judged against it.";
  if (p.experimentStatus !== "COMPLETED") return "The replay hasn't finished yet.";
  if (p.userId === p.proposer || p.userId === p.starter) return "You proposed this change or started the replay, so someone else has to judge the answers.";
  return null;
}
