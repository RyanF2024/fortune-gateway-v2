// Exact-match response cache, scoped per organisation. Deterministic key: app + model + input + options.
import { sha256, type Db } from "./common.server";

export const DEFAULT_CACHE_TTL = 3600;
export const MAX_CACHE_TTL = 86_400;

export async function cacheKey(appId: string, modelId: string, input: unknown, options: unknown) {
  return sha256(JSON.stringify({ a: appId, m: modelId, i: input, o: options ?? {} }));
}

export async function readCache(db: Db, org: string, key: string) {
  const { data } = await db.from("response_cache").select("*").eq("organization_id", org).eq("cache_key", key).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!data) return null;
  await db.from("response_cache").update({ hit_count: data.hit_count + 1 }).eq("organization_id", org).eq("cache_key", key);
  return data;
}

export async function writeCache(db: Db, row: {
  organization_id: string; cache_key: string; task_id: string; model_id: string; output: unknown;
  input_tokens: number; output_tokens: number; cost_amount: number; latency_ms: number; ttl: number;
}) {
  const { ttl, ...rest } = row;
  await db.from("response_cache").upsert({ ...rest, output: rest.output as any, hit_count: 0, expires_at: new Date(Date.now() + ttl * 1000).toISOString(), created_at: new Date().toISOString() });
}
