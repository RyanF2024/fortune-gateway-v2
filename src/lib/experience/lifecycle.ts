/**
 * Spec lifecycle (C6). Display freshness only: a CURRENT spec never grants authority,
 * and governed actions re-check everything server-side regardless of this state.
 */
export const SPEC_TTL_MS = 15 * 60_000;
export const DEPENDENCY_GROUPS = ["run", "attempts", "outcomes", "assure", "accept"] as const;
export type DependencyGroup = (typeof DEPENDENCY_GROUPS)[number];
export type Lifecycle = { generatedAt: string; expiresAt: string; fingerprints: Record<DependencyGroup, string> };
export type Freshness = { state: "CURRENT" | "STALE" | "EXPIRED" | "UNVERIFIED"; changed: DependencyGroup[] };

/** Stable JSON: sorted keys so equal evidence always yields the same text. */
function stable(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as any)[k])}`).join(",")}}`;
}

/** FNV-1a 32-bit ×2 change detector. Not a security primitive. */
export function fingerprint(v: unknown): string {
  const s = stable(v);
  let a = 0x811c9dc5, b = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ s.charCodeAt(s.length - 1 - i), 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

export function makeLifecycle(deps: Record<DependencyGroup, unknown>, now = Date.now()): Lifecycle {
  const fingerprints = Object.fromEntries(DEPENDENCY_GROUPS.map((g) => [g, fingerprint(deps[g])])) as Lifecycle["fingerprints"];
  return { generatedAt: new Date(now).toISOString(), expiresAt: new Date(now + SPEC_TTL_MS).toISOString(), fingerprints };
}

/** Changed evidence wins over expiry; missing or unreadable live evidence is UNVERIFIED, never CURRENT. */
export function compareLifecycle(spec: Lifecycle | undefined, live: Lifecycle["fingerprints"] | null, now = Date.now()): Freshness {
  if (!spec || !live) return { state: "UNVERIFIED", changed: [] };
  const changed = DEPENDENCY_GROUPS.filter((g) => spec.fingerprints[g] !== live[g]);
  if (changed.length) return { state: "STALE", changed };
  const exp = Date.parse(spec.expiresAt);
  if (!Number.isFinite(exp) || now >= exp) return { state: "EXPIRED", changed: [] };
  return { state: "CURRENT", changed: [] };
}

export const GROUP_LABEL: Record<DependencyGroup, string> = {
  run: "the run's status or result", attempts: "its execution attempts", outcomes: "its outcome evaluations",
  assure: "the agent version's assurance evidence", accept: "its ACCEPT review state",
};
