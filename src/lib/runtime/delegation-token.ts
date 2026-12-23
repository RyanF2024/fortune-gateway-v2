// Build 13.2: delegation execution token (DET) verification. Pure apart from Web Crypto; no database access.
// Asymmetric only (ES256 / EdDSA). The algorithm comes from the registered issuer key, never from the token,
// so a token cannot downgrade itself. A verified token proves who vouches for the request; it grants nothing
// until the recorded tenant binding is resolved.
import { parseTenantRef } from "./tenant-binding";

export const DELEGATION_HEADER = "x-gateway-delegation-token";
export const DELEGATION_AUDIENCE = "fortune-gateway";
export const DELEGATION_ALGORITHMS = ["ES256", "EdDSA"] as const;
export type DelegationAlgorithm = (typeof DELEGATION_ALGORITHMS)[number];
/** What a token may be spent on. A token without a `purpose` claim is an execution token; the two never substitute. */
export const DELEGATION_PURPOSES = ["execution", "tool_approval"] as const;
export type DelegationPurpose = (typeof DELEGATION_PURPOSES)[number];
/** Longest accepted token lifetime (exp - iat) and tolerated clock difference, in seconds. */
export const MAX_TOKEN_LIFETIME_S = 120;
export const CLOCK_SKEW_S = 30;
const MAX_TOKEN_BYTES = 4096;
const ISSUER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/;
const KEY_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const JTI_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;
const ACTOR_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:@-]{0,127}$/;
const PRODUCT_KEY_PATTERN = /^[a-z][a-z0-9-]{1,62}[a-z0-9]$/;
const HASH_PATTERN = /^[0-9a-f]{64}$/;
// Header parameters that would let a token nominate its own key.
const FORBIDDEN_HEADER_PARAMS = ["jwk", "jku", "x5u", "x5c", "x5t", "x5t#S256", "crit"];

export type DelegationErrorCode =
  | "DELEGATION_TOKEN_REQUIRED" | "DELEGATION_TOKEN_MALFORMED" | "DELEGATION_ALGORITHM_NOT_ALLOWED"
  | "DELEGATION_ISSUER_UNKNOWN" | "DELEGATION_ISSUER_REVOKED" | "DELEGATION_SIGNATURE_INVALID"
  | "DELEGATION_CLAIMS_INVALID" | "DELEGATION_TOKEN_EXPIRED" | "DELEGATION_TOKEN_NOT_YET_VALID"
  | "DELEGATION_TOKEN_LIFETIME_EXCEEDED" | "DELEGATION_AUDIENCE_MISMATCH" | "DELEGATION_REQUEST_MISMATCH"
  | "DELEGATION_PRODUCT_MISMATCH" | "DELEGATION_TOKEN_REPLAYED" | "DELEGATION_PURPOSE_MISMATCH";
export type DelegationFailure = { ok: false; status: 400 | 401 | 403; code: DelegationErrorCode; message: string };
const fail = (code: DelegationErrorCode, message: string, status: 400 | 401 | 403 = 401): DelegationFailure => ({ ok: false, status, code, message });

export type IssuerKey = { id: string; algorithm: string; public_key_jwk: unknown; status: string };
export type VerifiedDelegation = {
  issuerId: string; issuer: string; keyId: string; actorRef: string; tenantRef: string;
  productKey: string; jti: string; requestHash: string; expiresAt: number;
};

/** Deterministic JSON: object keys sorted at every depth, so key order and whitespace never change the hash. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(",")}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
}

/** SHA-256 (hex) of the canonical JSON of the whole request body. The token's `request_hash` must equal it. */
export async function canonicalRequestHash(body: unknown): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalJson(body)));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function b64urlBytes(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(s) || s.length % 4 === 1) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}
function b64urlJson(s: string): Record<string, unknown> | null {
  const bytes = b64urlBytes(s);
  if (!bytes) return null;
  try {
    const v: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}

export type DecodedToken = {
  ok: true; algorithm: DelegationAlgorithm; keyId: string; issuer: string;
  claims: Record<string, unknown>; signingInput: Uint8Array<ArrayBuffer>; signature: Uint8Array<ArrayBuffer>;
};

/** Structural decode only. Nothing returned here is trusted until the signature has been verified. */
export function decodeDelegationToken(token: unknown): DecodedToken | DelegationFailure {
  if (typeof token !== "string" || !token || token.length > MAX_TOKEN_BYTES) return fail("DELEGATION_TOKEN_MALFORMED", "The delegation token is missing or too large.");
  const parts = token.split(".");
  if (parts.length !== 3) return fail("DELEGATION_TOKEN_MALFORMED", "The delegation token must be a compact signed token with three parts.");
  const [h, p, s] = parts as [string, string, string];
  const header = b64urlJson(h);
  const claims = b64urlJson(p);
  const signature = b64urlBytes(s);
  if (!header || !claims || !signature) return fail("DELEGATION_TOKEN_MALFORMED", "The delegation token could not be decoded.");
  const alg = header["alg"];
  if (typeof alg !== "string" || !(DELEGATION_ALGORITHMS as readonly string[]).includes(alg))
    return fail("DELEGATION_ALGORITHM_NOT_ALLOWED", "Delegation tokens must be signed with ES256 or EdDSA.");
  if (FORBIDDEN_HEADER_PARAMS.some((k) => k in header)) return fail("DELEGATION_TOKEN_MALFORMED", "The delegation token header carries a parameter that is not accepted.");
  const kid = header["kid"];
  if (typeof kid !== "string" || !KEY_ID_PATTERN.test(kid)) return fail("DELEGATION_TOKEN_MALFORMED", "The delegation token header needs a key id (kid).");
  const iss = claims["iss"];
  if (typeof iss !== "string" || !ISSUER_PATTERN.test(iss)) return fail("DELEGATION_CLAIMS_INVALID", "The delegation token needs an issuer (iss).");
  return { ok: true, algorithm: alg as DelegationAlgorithm, keyId: kid, issuer: iss, claims, signingInput: new TextEncoder().encode(`${h}.${p}`), signature };
}

/** True only for a public EC P-256 or Ed25519 key matching the algorithm; private or symmetric material is refused. */
export function isPublicJwk(jwk: unknown, algorithm: string): jwk is JsonWebKey {
  if (!jwk || typeof jwk !== "object" || Array.isArray(jwk)) return false;
  const j = jwk as Record<string, unknown>;
  if (["d", "p", "q", "dp", "dq", "qi", "k"].some((k) => k in j)) return false;
  if (algorithm === "ES256") return j["kty"] === "EC" && j["crv"] === "P-256" && typeof j["x"] === "string" && typeof j["y"] === "string";
  if (algorithm === "EdDSA") return j["kty"] === "OKP" && j["crv"] === "Ed25519" && typeof j["x"] === "string";
  return false;
}

async function verifySignature(d: DecodedToken, jwk: JsonWebKey): Promise<boolean> {
  try {
    const { kty, crv, x, y } = jwk;
    const pub = { kty, crv, x, ...(y ? { y } : {}) } as JsonWebKey; // drop alg/use/key_ops hints
    if (d.algorithm === "ES256") {
      if (d.signature.length !== 64) return false;
      const key = await crypto.subtle.importKey("jwk", pub, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
      return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, d.signature, d.signingInput);
    }
    if (d.signature.length !== 64) return false;
    const key = await crypto.subtle.importKey("jwk", pub, { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, key, d.signature, d.signingInput);
  } catch { return false; }
}

const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);

/** Claim checks, applied only after the signature verified. `now` is epoch milliseconds. */
export function validateDelegationClaims(d: DecodedToken, issuerId: string, opts: { now: number; requestHash: string; purpose?: DelegationPurpose }): { ok: true; value: VerifiedDelegation } | DelegationFailure {
  const c = d.claims;
  // Build 13.4: an approval assertion can never start a run, and a run token can never decide an approval.
  const purpose = c["purpose"] === undefined ? "execution" : c["purpose"];
  if (purpose !== (opts.purpose ?? "execution"))
    return fail("DELEGATION_PURPOSE_MISMATCH", "This delegation token was issued for a different purpose.", 403);
  const aud = c["aud"];
  if (!(aud === DELEGATION_AUDIENCE || (Array.isArray(aud) && aud.length === 1 && aud[0] === DELEGATION_AUDIENCE)))
    return fail("DELEGATION_AUDIENCE_MISMATCH", `The delegation token audience (aud) must be '${DELEGATION_AUDIENCE}'.`);
  const iat = int(c["iat"]), exp = int(c["exp"]);
  if (iat === null || exp === null || exp <= iat) return fail("DELEGATION_CLAIMS_INVALID", "The delegation token needs integer iat and exp claims, with exp after iat.");
  if (exp - iat > MAX_TOKEN_LIFETIME_S) return fail("DELEGATION_TOKEN_LIFETIME_EXCEEDED", `A delegation token may live at most ${MAX_TOKEN_LIFETIME_S} seconds.`);
  const nowS = opts.now / 1000;
  if (nowS >= exp) return fail("DELEGATION_TOKEN_EXPIRED", "The delegation token has expired.");
  const nbf = c["nbf"] === undefined ? iat : int(c["nbf"]);
  if (nbf === null) return fail("DELEGATION_CLAIMS_INVALID", "The nbf claim must be an integer.");
  if (Math.max(iat, nbf) > nowS + CLOCK_SKEW_S) return fail("DELEGATION_TOKEN_NOT_YET_VALID", "The delegation token is not valid yet.");
  const jti = c["jti"];
  if (typeof jti !== "string" || !JTI_PATTERN.test(jti)) return fail("DELEGATION_CLAIMS_INVALID", "The delegation token needs a unique id (jti) of 16 to 128 characters.");
  const sub = c["sub"];
  if (typeof sub !== "string" || !ACTOR_PATTERN.test(sub)) return fail("DELEGATION_CLAIMS_INVALID", "The delegation token needs an actor reference (sub).");
  const tenantRef = parseTenantRef(c["tenant_ref"]);
  if (!tenantRef) return fail("DELEGATION_CLAIMS_INVALID", "The delegation token needs a well-formed tenant_ref claim.");
  const productKey = c["product_key"];
  if (typeof productKey !== "string" || !PRODUCT_KEY_PATTERN.test(productKey)) return fail("DELEGATION_CLAIMS_INVALID", "The delegation token needs a product_key claim.");
  const rh = c["request_hash"];
  if (typeof rh !== "string" || !HASH_PATTERN.test(rh)) return fail("DELEGATION_CLAIMS_INVALID", "The delegation token needs a request_hash claim (lowercase hex SHA-256).");
  if (rh !== opts.requestHash) return fail("DELEGATION_REQUEST_MISMATCH", "The delegation token was issued for a different request body.", 403);
  return { ok: true, value: { issuerId, issuer: d.issuer, keyId: d.keyId, actorRef: sub, tenantRef, productKey, jti, requestHash: rh, expiresAt: exp * 1000 } };
}

/**
 * Full verification: decode, find the registered key for (iss, kid), verify the signature with the key's own
 * algorithm, then check claims. `resolveKey` returns the registered issuer row or null.
 */
export async function verifyDelegationToken(
  token: unknown,
  opts: { now: number; requestHash: string; purpose?: DelegationPurpose; resolveKey: (issuer: string, keyId: string) => Promise<IssuerKey | null> },
): Promise<{ ok: true; value: VerifiedDelegation; claims?: Record<string, unknown> } | DelegationFailure> {
  const d = decodeDelegationToken(token);
  if (!d.ok) return d;
  const key = await opts.resolveKey(d.issuer, d.keyId);
  if (!key) return fail("DELEGATION_ISSUER_UNKNOWN", "No delegation issuer key is registered for this application, issuer and key id.");
  if (key.status !== "ACTIVE") return fail("DELEGATION_ISSUER_REVOKED", "This delegation issuer key has been revoked.");
  if (key.algorithm !== d.algorithm) return fail("DELEGATION_ALGORITHM_NOT_ALLOWED", "The token algorithm does not match the registered issuer key.");
  if (!isPublicJwk(key.public_key_jwk, key.algorithm)) return fail("DELEGATION_ISSUER_UNKNOWN", "The registered issuer key is not a usable public key.");
  if (!(await verifySignature(d, key.public_key_jwk))) return fail("DELEGATION_SIGNATURE_INVALID", "The delegation token signature is not valid.");
  const r = validateDelegationClaims(d, key.id, opts);
  // Extra claims are exposed only for purposes that define them, and only after signature and claim checks passed.
  return r.ok && opts.purpose === "tool_approval" ? { ...r, claims: d.claims } : r;
}

export type ClaimOutcome = "CLAIMED" | "IDEMPOTENT_REPLAY" | "IDEMPOTENCY_CONFLICT" | "IDEMPOTENCY_IN_PROGRESS"
  | "DELEGATION_TOKEN_REPLAYED" | "DELEGATION_ISSUER_REVOKED" | "TENANT_BINDING_NOT_FOUND" | "DELEGATION_TOKEN_EXPIRED";

/** Maps the atomic claim result to the caller-facing error. Anything unrecognised fails closed. */
export function claimRefusal(outcome: string | null | undefined): { status: number; code: string; message: string } | null {
  switch (outcome) {
    case "CLAIMED": case "IDEMPOTENT_REPLAY": return null;
    case "IDEMPOTENCY_CONFLICT": return { status: 409, code: outcome, message: "This idempotency key was used with a different request body." };
    case "IDEMPOTENCY_IN_PROGRESS": return { status: 409, code: outcome, message: "A request with this idempotency key is still running." };
    case "DELEGATION_TOKEN_REPLAYED": return { status: 401, code: outcome, message: "This delegation token has already been used." };
    case "DELEGATION_ISSUER_REVOKED": return { status: 401, code: outcome, message: "This delegation issuer key has been revoked." };
    case "DELEGATION_TOKEN_EXPIRED": return { status: 401, code: outcome, message: "The delegation token has expired." };
    case "TENANT_BINDING_NOT_FOUND": return { status: 403, code: outcome, message: "No active tenant binding exists for this tenant reference." };
    default: return { status: 503, code: "DELEGATION_UNAVAILABLE", message: "The delegated request could not be claimed; nothing was sent." };
  }
}
