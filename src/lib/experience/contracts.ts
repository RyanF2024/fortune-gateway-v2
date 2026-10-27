import { z } from "zod";

/**
 * Experience Fabric v1 — static, trusted contracts. No database registry: capabilities,
 * renderers and interactions are fixed in code so no payload can add or widen them.
 */
export const EXPERIENCE_SPEC_VERSION = 1 as const;
export const LIMITS = { blocks: 12, rows: 200, columns: 10, cellChars: 200, textChars: 4000, specBytes: 65536, matrixOptions: 12, matrixCriteria: 10, metrics: 16 } as const;

/** Result validity is never a single boolean (spec §4). */
export const RESULT_STATES = ["COMPLETED", "FAILED", "PARTIAL", "UNAVAILABLE", "IN_PROGRESS"] as const;
export const OUTCOME_STATES = ["SUCCEEDED", "FAILED", "PARTIAL", "NOT_EVALUATED", "INCONCLUSIVE", "NOT_APPLICABLE"] as const;
export const EVIDENCE_STATES = ["VERIFIED", "UNVERIFIED", "MISSING", "PARTIAL"] as const;

/** Local display interactions never persist. Persistent commands have a separate allowlist. */
export const ACTIONS = {
  "assure.check_run_version": { version: 1, persistent: true, minimumRole: "DEVELOPER", handler: "checkAgentVersion", grantsLiveAuthority: false, inference: false },
  "accept.submit_review_request": { version: 1, persistent: true, minimumRole: "DEVELOPER", handler: "submitRunAcceptReview", grantsLiveAuthority: false, inference: false },
} as const;
export const runAssureActionSchema = z.object({ action: z.literal("assure.check_run_version"), actionVersion: z.literal(1), taskId: z.string().uuid() }).strict();
export const runAcceptActionSchema = z.object({ action: z.literal("accept.submit_review_request"), actionVersion: z.literal(1), taskId: z.string().uuid() }).strict();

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

const acceptActionBlock = z.object({
  kind: z.literal("acceptAction"), action: z.literal("accept.submit_review_request"), actionVersion: z.literal(1),
  availability: z.enum(["AVAILABLE", "BLOCKED"]), reason: text(200),
  versionId: z.string().uuid().nullable(), versionNumber: z.number().int().positive().nullable(),
  deploymentMode: z.literal("SHADOW"), trafficPercent: z.literal(0),
  request: z.object({ id: z.string().uuid(), status: text(40) }).strict().nullable(),
}).strict();

const blockKey = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
const requiredText = (max: number) => z.string().trim().min(1).max(max);
const evidenceRefs = z.array(evidence).max(8);

/** Display-only contract. No score, winner, executable expression or approval authority. */
export const decisionMatrixBlockSchema = z.object({
  kind: z.literal("decisionMatrix"), blockVersion: z.literal(1), title: requiredText(120),
  options: z.array(z.object({ key: blockKey, label: requiredText(80) }).strict()).min(1).max(LIMITS.matrixOptions),
  criteria: z.array(z.object({ key: blockKey, label: requiredText(80), description: text(300), critical: z.boolean() }).strict()).min(1).max(LIMITS.matrixCriteria),
  cells: z.array(z.object({ optionKey: blockKey, criterionKey: blockKey, result: z.enum(["PASS", "FAIL", "UNKNOWN", "NOT_APPLICABLE"]), note: requiredText(300), evidence: evidenceRefs }).strict()).min(1).max(LIMITS.matrixOptions * LIMITS.matrixCriteria),
}).strict().superRefine((block, ctx) => {
  const options = new Set(block.options.map((o) => o.key));
  const criteria = new Set(block.criteria.map((c) => c.key));
  const pairs = new Set<string>();
  if (options.size !== block.options.length || criteria.size !== block.criteria.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Duplicate matrix keys" });
  for (const cell of block.cells) {
    const pair = `${cell.optionKey}:${cell.criterionKey}`;
    if (!options.has(cell.optionKey) || !criteria.has(cell.criterionKey) || pairs.has(pair)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid matrix cell reference" });
    pairs.add(pair);
    if (["PASS", "FAIL"].includes(cell.result) && !cell.evidence.some((e) => e.state === "VERIFIED")) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Conclusive matrix results require verified evidence" });
  }
  if (pairs.size !== options.size * criteria.size) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Every option/criterion pair must be explicit, including unknowns" });
});

/** Values describe existing evidence; no formulas, billing rules or automatic calculations. */
export const metricGridBlockSchema = z.object({
  kind: z.literal("metricGrid"), blockVersion: z.literal(1), title: requiredText(120),
  metrics: z.array(z.object({
    key: blockKey, label: requiredText(80), value: z.number().finite().nullable(),
    unit: z.enum(["USD", "MS", "TOKENS", "COUNT", "PERCENT", "RATIO"]),
    state: z.enum(["MEASURED", "ESTIMATED", "UNKNOWN"]), note: requiredText(300),
    sampleCount: z.number().int().nonnegative().nullable(), coveragePercent: z.number().min(0).max(100).nullable(), evidence: evidenceRefs,
  }).strict()).min(1).max(LIMITS.metrics),
}).strict().superRefine((block, ctx) => {
  if (new Set(block.metrics.map((m) => m.key)).size !== block.metrics.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Duplicate metric keys" });
  for (const metric of block.metrics) {
    if ((metric.state === "UNKNOWN") !== (metric.value === null)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Unknown values must be null; known values must be numeric" });
    if (metric.value !== null && (metric.value < 0 || (metric.unit === "PERCENT" && metric.value > 100) || (["COUNT", "TOKENS"].includes(metric.unit) && !Number.isInteger(metric.value)))) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Metric value is outside its unit domain" });
    if (metric.state === "MEASURED" && !metric.evidence.some((e) => e.state === "VERIFIED")) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Measured metrics require verified evidence" });
  }
});

export type DecisionMatrixBlock = z.infer<typeof decisionMatrixBlockSchema>;
export type MetricGridBlock = z.infer<typeof metricGridBlockSchema>;
/** Reserved for future contracts without an implemented renderer. */
export const DRAFT_BLOCK_SCHEMAS = {} as const;

export const RENDERERS = {
  report: { version: 1, schema: reportBlock },
  table: { version: 1, schema: tableBlock },
  evidence: { version: 1, schema: evidenceBlock },
  action: { version: 1, schema: actionBlock },
  acceptAction: { version: 1, schema: acceptActionBlock },
  decisionMatrix: { version: 1, schema: decisionMatrixBlockSchema },
  metricGrid: { version: 1, schema: metricGridBlockSchema },
} as const;

/** Standalone display blocks use the same byte boundary and static registry as full specs. */
export function validateDisplayBlock(kind: "decisionMatrix", input: unknown): DecisionMatrixBlock | null;
export function validateDisplayBlock(kind: "metricGrid", input: unknown): MetricGridBlock | null;
export function validateDisplayBlock(kind: "decisionMatrix" | "metricGrid", input: unknown): DecisionMatrixBlock | MetricGridBlock | null {
  try {
    if (new TextEncoder().encode(JSON.stringify(input) ?? "").length > LIMITS.specBytes) return null;
    const parsed = RENDERERS[kind].schema.safeParse(input);
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}

const hexFp = z.string().regex(/^[0-9a-f]{16}$/);
export const experienceSpecSchema = z.object({
  specVersion: z.literal(EXPERIENCE_SPEC_VERSION),
  capability: z.literal("run_evidence_report"),
  source: z.object({ kind: z.literal("ai_task"), id: z.string().uuid() }).strict(),
  resultState: z.enum(RESULT_STATES),
  outcomeState: z.enum(OUTCOME_STATES),
  generatedBy: z.literal("DETERMINISTIC"),
  lifecycle: z.object({ generatedAt: z.string().datetime(), expiresAt: z.string().datetime(), fingerprints: z.object({ run: hexFp, attempts: hexFp, outcomes: hexFp, assure: hexFp, accept: hexFp }).strict() }).strict().optional(),
  blocks: z.array(z.union([z.discriminatedUnion("kind", [reportBlock, tableBlock, evidenceBlock, actionBlock, acceptActionBlock]), decisionMatrixBlockSchema, metricGridBlockSchema])).min(1).max(LIMITS.blocks),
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
