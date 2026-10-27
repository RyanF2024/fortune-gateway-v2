import { z } from "zod";

/**
 * Experience Fabric v1 — static, trusted contracts. No database registry: capabilities,
 * renderers and interactions are fixed in code so no payload can add or widen them.
 */
export const EXPERIENCE_SPEC_VERSION = 1 as const;
export const LIMITS = { blocks: 12, rows: 200, columns: 10, cellChars: 200, textChars: 4000, specBytes: 65536 } as const;

/** Result validity is never a single boolean (spec §4). */
export const RESULT_STATES = ["COMPLETED", "FAILED", "PARTIAL", "UNAVAILABLE", "IN_PROGRESS"] as const;
export const OUTCOME_STATES = ["SUCCEEDED", "FAILED", "PARTIAL", "NOT_EVALUATED", "INCONCLUSIVE", "NOT_APPLICABLE"] as const;
export const EVIDENCE_STATES = ["VERIFIED", "UNVERIFIED", "MISSING", "PARTIAL"] as const;

/** Local display interactions never persist. Persistent commands have a separate allowlist. */
export const ACTIONS = {
  "assure.check_run_version": { version: 1, persistent: true, minimumRole: "DEVELOPER", handler: "checkAgentVersion", grantsLiveAuthority: false, inference: false },
} as const;
export const runAssureActionSchema = z.object({ action: z.literal("assure.check_run_version"), actionVersion: z.literal(1), taskId: z.string().uuid() }).strict();

export const INTERACTIONS = {
  "table.sort": { version: 1, persistent: false, mutatesCanonical: false },
  "table.filter": { version: 1, persistent: false, mutatesCanonical: false },
} as const;
export type InteractionType = keyof typeof INTERACTIONS;

export function resolveInteraction(name: unknown): { ok: true; type: InteractionType } | { ok: false; reason: string } {
  if (typeof name === "string" && Object.prototype.hasOwnProperty.call(INTERACTIONS, name)) return { ok: true, type: name as InteractionType };
  return { ok: false, reason: "UNKNOWN_INTERACTION" };
}

const text = (max: number) => z.string().max(max);
const evidence = z.object({ label: text(80), state: z.enum(EVIDENCE_STATES), note: text(300), ref: z.string().regex(/^\/app\/[a-z0-9/_-]+$/i).max(200).optional() }).strict();

const reportBlock = z.object({ kind: z.literal("report"), title: text(120), sections: z.array(z.object({ heading: text(120), body: text(LIMITS.textChars) }).strict()).max(8) }).strict();
const tableBlock = z.object({
  kind: z.literal("table"), title: text(120),
  columns: z.array(z.object({ key: z.string().regex(/^[a-z_]{1,32}$/), label: text(40), type: z.enum(["text", "number"]) }).strict()).min(1).max(LIMITS.columns),
  rows: z.array(z.record(z.string(), z.union([text(LIMITS.cellChars), z.number().finite(), z.null()]))).max(LIMITS.rows),
  interactions: z.array(z.enum(Object.keys(INTERACTIONS) as [InteractionType, ...InteractionType[]])).max(2),
}).strict();
const evidenceBlock = z.object({ kind: z.literal("evidence"), title: text(120), items: z.array(evidence).max(20) }).strict();
const actionBlock = z.object({
  kind: z.literal("action"), action: z.literal("assure.check_run_version"), actionVersion: z.literal(1),
  availability: z.enum(["AVAILABLE", "BLOCKED"]), reason: text(200),
  versionId: z.string().uuid().nullable(), versionNumber: z.number().int().positive().nullable(),
  decision: z.object({ id: z.string().uuid(), verdict: z.enum(["APPROVE", "BLOCK", "REJECT", "MANUAL_REVIEW", "INCONCLUSIVE"]), level: text(20), createdAt: z.string().datetime() }).strict().nullable(),
}).strict();

export const RENDERERS = {
  report: { version: 1, schema: reportBlock },
  table: { version: 1, schema: tableBlock },
  evidence: { version: 1, schema: evidenceBlock },
  action: { version: 1, schema: actionBlock },
} as const;

export const experienceSpecSchema = z.object({
  specVersion: z.literal(EXPERIENCE_SPEC_VERSION),
  capability: z.literal("run_evidence_report"),
  source: z.object({ kind: z.literal("ai_task"), id: z.string().uuid() }).strict(),
  resultState: z.enum(RESULT_STATES),
  outcomeState: z.enum(OUTCOME_STATES),
  generatedBy: z.literal("DETERMINISTIC"),
  blocks: z.array(z.discriminatedUnion("kind", [reportBlock, tableBlock, evidenceBlock, actionBlock])).min(1).max(LIMITS.blocks),
}).strict();
export type ExperienceSpec = z.infer<typeof experienceSpecSchema>;

export type ValidationResult = { ok: true; spec: ExperienceSpec } | { ok: false; state: "BLOCKED"; reason: string };

/** Validates any (possibly untrusted) spec before rendering. Oversized or unknown → BLOCKED. */
export function validateSpec(input: unknown): ValidationResult {
  let size = 0;
  try { size = new TextEncoder().encode(JSON.stringify(input) ?? "").length; } catch { return { ok: false, state: "BLOCKED", reason: "UNSERIALISABLE_SPEC" }; }
  if (size > LIMITS.specBytes) return { ok: false, state: "BLOCKED", reason: "SPEC_TOO_LARGE" };
  const r = experienceSpecSchema.safeParse(input);
  if (!r.success) return { ok: false, state: "BLOCKED", reason: "INVALID_SPEC" };
  for (const b of r.data.blocks) if (b.kind === "table") {
    const keys = new Set(b.columns.map((c) => c.key));
    if (b.rows.some((row) => Object.keys(row).some((k) => !keys.has(k)))) return { ok: false, state: "BLOCKED", reason: "INVALID_SPEC" };
  }
  return { ok: true, spec: r.data };
}
