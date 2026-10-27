// Fetch rows filtered by a large ID list in small batches so request URLs stay short.
export const IN_CHUNK = 100;
export async function selectInChunks<T>(ids: string[], run: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: unknown }>, size = IN_CHUNK): Promise<{ data: T[]; error: unknown }> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += size) {
    const r = await run(ids.slice(i, i + size));
    if (r.error) return { data: out, error: r.error };
    out.push(...(r.data ?? []));
  }
  return { data: out, error: null };
}
