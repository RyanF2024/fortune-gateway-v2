import { describe, it, expect } from "vitest";
import {
  canonicalJson, canonicalRequestHash, claimRefusal, decodeDelegationToken, isPublicJwk, verifyDelegationToken,
  DELEGATION_AUDIENCE, MAX_TOKEN_LIFETIME_S, type IssuerKey,
} from "./delegation-token";

const b64 = (b: Uint8Array | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : b;
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
type Alg = "ES256" | "EdDSA";
const params = (alg: Alg) => (alg === "ES256" ? { name: "ECDSA", namedCurve: "P-256" } : { name: "Ed25519" });
async function keypair(alg: Alg) {
  const kp = (await crypto.subtle.generateKey(params(alg), true, ["sign", "verify"])) as CryptoKeyPair;
  return { privateKey: kp.privateKey, jwk: await crypto.subtle.exportKey("jwk", kp.publicKey), privateJwk: await crypto.subtle.exportKey("jwk", kp.privateKey) };
}
async function sign(alg: Alg, key: CryptoKey, claims: Record<string, unknown>, header: Record<string, unknown> = {}) {
  const input = `${b64(JSON.stringify({ alg, kid: "key-1", typ: "JWT", ...header }))}.${b64(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign(alg === "ES256" ? { name: "ECDSA", hash: "SHA-256" } : { name: "Ed25519" }, key, new TextEncoder().encode(input));
  return `${input}.${b64(new Uint8Array(sig))}`;
}

const NOW = 1_800_000_000_000;
const body = { application: "collect-os", input: [{ role: "user", content: "hello" }], idempotency_key: "k-1" };
async function fixture(alg: Alg = "ES256") {
  const k = await keypair(alg);
  const requestHash = await canonicalRequestHash(body);
  const claims = {
    iss: "collect-os-backend", aud: DELEGATION_AUDIENCE, sub: "user_42", tenant_ref: "tenant_991823", product_key: "collect-os",
    request_hash: requestHash, jti: "jti-0123456789abcdef", iat: NOW / 1000 - 5, exp: NOW / 1000 + 60,
  };
  const row: IssuerKey = { id: "issuer-1", algorithm: alg, public_key_jwk: k.jwk, status: "ACTIVE" };
  const opts = { now: NOW, requestHash, resolveKey: async (iss: string, kid: string) => (iss === "collect-os-backend" && kid === "key-1" ? row : null) };
  return { k, claims, row, opts, requestHash, alg };
}
const code = async (p: ReturnType<typeof verifyDelegationToken>) => { const r = await p; return r.ok ? "OK" : r.code; };

describe("delegation token verification", () => {
  it.each(["ES256", "EdDSA"] as const)("accepts a valid %s token and returns the verified claims", async (alg) => {
    const f = await fixture(alg);
    const r = await verifyDelegationToken(await sign(alg, f.k.privateKey, f.claims), f.opts);
    expect(r).toEqual({ ok: true, value: {
      issuerId: "issuer-1", issuer: "collect-os-backend", keyId: "key-1", actorRef: "user_42", tenantRef: "tenant_991823",
      productKey: "collect-os", jti: "jti-0123456789abcdef", requestHash: f.requestHash, expiresAt: NOW + 60_000 } });
  });

  it("rejects a token signed by a different key", async () => {
    const f = await fixture();
    const other = await keypair("ES256");
    expect(await code(verifyDelegationToken(await sign("ES256", other.privateKey, f.claims), f.opts))).toBe("DELEGATION_SIGNATURE_INVALID");
  });

  it("rejects claims altered after signing", async () => {
    const f = await fixture();
    const [h, , s] = (await sign("ES256", f.k.privateKey, f.claims)).split(".");
    const forged = `${h}.${b64(JSON.stringify({ ...f.claims, tenant_ref: "another_tenant" }))}.${s}`;
    expect(await code(verifyDelegationToken(forged, f.opts))).toBe("DELEGATION_SIGNATURE_INVALID");
  });

  it("refuses symmetric and unsigned algorithms before any key lookup", async () => {
    const f = await fixture();
    let lookups = 0;
    const opts = { ...f.opts, resolveKey: async () => { lookups++; return f.row; } };
    for (const alg of ["HS256", "none", "RS256"]) {
      const t = `${b64(JSON.stringify({ alg, kid: "key-1" }))}.${b64(JSON.stringify(f.claims))}.${b64("x".repeat(32))}`;
      expect(await code(verifyDelegationToken(t, opts))).toBe("DELEGATION_ALGORITHM_NOT_ALLOWED");
    }
    expect(lookups).toBe(0);
  });

  it("takes the algorithm from the registered key, not the token", async () => {
    const f = await fixture("ES256");
    const ed = await keypair("EdDSA");
    expect(await code(verifyDelegationToken(await sign("EdDSA", ed.privateKey, f.claims), f.opts))).toBe("DELEGATION_ALGORITHM_NOT_ALLOWED");
  });

  it("refuses a token that nominates its own key", async () => {
    const f = await fixture();
    const attacker = await keypair("ES256");
    const t = await sign("ES256", attacker.privateKey, f.claims, { jwk: attacker.jwk });
    expect(await code(verifyDelegationToken(t, f.opts))).toBe("DELEGATION_TOKEN_MALFORMED");
  });

  it("rejects unknown and revoked issuer keys", async () => {
    const f = await fixture();
    expect(await code(verifyDelegationToken(await sign("ES256", f.k.privateKey, f.claims, { kid: "key-2" }), f.opts))).toBe("DELEGATION_ISSUER_UNKNOWN");
    f.row.status = "REVOKED";
    expect(await code(verifyDelegationToken(await sign("ES256", f.k.privateKey, f.claims), f.opts))).toBe("DELEGATION_ISSUER_REVOKED");
  });

  it("never verifies against stored private key material", async () => {
    const f = await fixture();
    f.row.public_key_jwk = f.k.privateJwk;
    expect(isPublicJwk(f.k.privateJwk, "ES256")).toBe(false);
    expect(await code(verifyDelegationToken(await sign("ES256", f.k.privateKey, f.claims), f.opts))).toBe("DELEGATION_ISSUER_UNKNOWN");
  });

  it("enforces expiry, start time and the maximum lifetime", async () => {
    const f = await fixture();
    const t = (c: Record<string, unknown>) => sign("ES256", f.k.privateKey, { ...f.claims, ...c });
    const s = NOW / 1000;
    expect(await code(verifyDelegationToken(await t({ iat: s - 100, exp: s }), f.opts))).toBe("DELEGATION_TOKEN_EXPIRED");
    expect(await code(verifyDelegationToken(await t({ iat: s + 31, exp: s + 90 }), f.opts))).toBe("DELEGATION_TOKEN_NOT_YET_VALID");
    expect(await code(verifyDelegationToken(await t({ iat: s + 20, exp: s + 90 }), f.opts))).toBe("OK"); // within clock skew
    expect(await code(verifyDelegationToken(await t({ iat: s - 1, exp: s - 1 + MAX_TOKEN_LIFETIME_S + 1 }), f.opts))).toBe("DELEGATION_TOKEN_LIFETIME_EXCEEDED");
    expect(await code(verifyDelegationToken(await t({ exp: undefined }), f.opts))).toBe("DELEGATION_CLAIMS_INVALID");
    expect(await code(verifyDelegationToken(await t({ exp: "soon" }), f.opts))).toBe("DELEGATION_CLAIMS_INVALID");
  });

  it("requires the Gateway audience, a unique id, an actor and a well-formed tenant reference", async () => {
    const f = await fixture();
    const t = (c: Record<string, unknown>) => sign("ES256", f.k.privateKey, { ...f.claims, ...c });
    expect(await code(verifyDelegationToken(await t({ aud: "another-service" }), f.opts))).toBe("DELEGATION_AUDIENCE_MISMATCH");
    expect(await code(verifyDelegationToken(await t({ aud: [DELEGATION_AUDIENCE, "another-service"] }), f.opts))).toBe("DELEGATION_AUDIENCE_MISMATCH");
    expect(await code(verifyDelegationToken(await t({ jti: "short" }), f.opts))).toBe("DELEGATION_CLAIMS_INVALID");
    expect(await code(verifyDelegationToken(await t({ sub: "" }), f.opts))).toBe("DELEGATION_CLAIMS_INVALID");
    expect(await code(verifyDelegationToken(await t({ tenant_ref: "bad ref!" }), f.opts))).toBe("DELEGATION_CLAIMS_INVALID");
    expect(await code(verifyDelegationToken(await t({ product_key: undefined }), f.opts))).toBe("DELEGATION_CLAIMS_INVALID");
  });

  it("binds the token to the exact request body", async () => {
    const f = await fixture();
    const token = await sign("ES256", f.k.privateKey, f.claims);
    const otherHash = await canonicalRequestHash({ ...body, input: [{ role: "user", content: "something else" }] });
    expect(await code(verifyDelegationToken(token, { ...f.opts, requestHash: otherHash }))).toBe("DELEGATION_REQUEST_MISMATCH");
  });

  it("rejects malformed tokens", () => {
    for (const t of [undefined, "", "a.b", "a.b.c.d", "!!.??.**", `${b64("[]")}.${b64("{}")}.${b64("x")}`, "x".repeat(5000)]) {
      const r = decodeDelegationToken(t);
      expect(r.ok).toBe(false);
    }
  });
});

describe("canonical request hash", () => {
  it("ignores key order and whitespace but not content", async () => {
    const a = await canonicalRequestHash(JSON.parse('{"application":"x","input":[{"role":"user","content":"hi"}],"options":{"b":1,"a":2}}'));
    const b = await canonicalRequestHash(JSON.parse('{ "options": {"a":2, "b":1},\n "input":[{"content":"hi","role":"user"}], "application":"x" }'));
    const c = await canonicalRequestHash(JSON.parse('{"application":"x","input":[{"role":"user","content":"hi!"}],"options":{"b":1,"a":2}}'));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });
  it("keeps array order significant", () => {
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
    expect(canonicalJson({ b: [{ d: 1, c: 2 }], a: null })).toBe('{"a":null,"b":[{"c":2,"d":1}]}');
  });
});

describe("atomic claim outcomes", () => {
  it("lets only a claim or a replay proceed", () => {
    expect(claimRefusal("CLAIMED")).toBeNull();
    expect(claimRefusal("IDEMPOTENT_REPLAY")).toBeNull();
  });
  it("maps refusals to their status and code", () => {
    expect(claimRefusal("DELEGATION_TOKEN_REPLAYED")).toMatchObject({ status: 401, code: "DELEGATION_TOKEN_REPLAYED" });
    expect(claimRefusal("IDEMPOTENCY_CONFLICT")).toMatchObject({ status: 409, code: "IDEMPOTENCY_CONFLICT" });
    expect(claimRefusal("IDEMPOTENCY_IN_PROGRESS")).toMatchObject({ status: 409, code: "IDEMPOTENCY_IN_PROGRESS" });
    expect(claimRefusal("TENANT_BINDING_NOT_FOUND")).toMatchObject({ status: 403 });
  });
  it("fails closed on a missing or unknown outcome", () => {
    for (const o of [null, undefined, "", "SOMETHING_NEW"]) expect(claimRefusal(o)).toMatchObject({ status: 503, code: "DELEGATION_UNAVAILABLE" });
  });
});
