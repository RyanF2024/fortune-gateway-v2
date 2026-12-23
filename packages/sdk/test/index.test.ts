import { describe, it, expect, vi } from 'vitest';
import { FortuneGateway, FortuneGatewayError } from '../src/index';
const request = { application: 'support', input: [{ role: 'user' as const, content: 'Summarise this ticket' }], idempotency_key: 'request-1' };
const result = { id: 'task-1', object: 'ai.response', status: 'completed', model: null, provider: null, output: [{role:'assistant',content:'Summary'}], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 }, cost: { amount: .01, currency: 'USD' }, latency_ms: 20, trace_id: 'trace-1' };
describe('Generate SDK', () => {
  it('sends the exact body and auth to the canonical endpoint', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(result));
    const client = new FortuneGateway({ apiKey: 'test-key', fetch: fetcher });
    expect(await client.generate(request)).toEqual(result);
    const [url, options] = fetcher.mock.calls[0] ?? [];
    expect(String(url)).toBe('https://fortune-gateway-app.lovable.app/api/public/v1/ai/generate');
    expect(options?.method).toBe('POST');
    expect(options?.headers).toEqual({Authorization:'Bearer test-key','Content-Type':'application/json'});
    expect(options?.body).toBe(JSON.stringify(request));
    expect(options?.redirect).toBe('error');
  });
  it('sends a delegation token only in the canonical header', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(result));
    await new FortuneGateway({ apiKey: 'test-key', fetch: fetcher }).generate(request, { delegationToken: 'a.b.c' });
    expect(fetcher.mock.calls[0]?.[1]?.headers).toEqual({Authorization:'Bearer test-key','Content-Type':'application/json','X-Gateway-Delegation-Token':'a.b.c'});
  });
  it('preserves errors, trace, task and Retry-After without retrying', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({id:'task-1',object:'error',error:{code:'RECONCILIATION_REQUIRED',message:'Uncertain',retryable:false},trace_id:'trace-1'},{status:409,headers:{'Retry-After':'60'}}));
    const client = new FortuneGateway({apiKey:'test',fetch:fetcher});
    await expect(client.generate(request)).rejects.toMatchObject({status:409,code:'RECONCILIATION_REQUIRED',traceId:'trace-1',taskId:'task-1',retryAfter:'60',retryable:false});
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('returns terminal failed tasks rather than treating HTTP 200 as fulfilment', async () => {
    const client = new FortuneGateway({apiKey:'test',fetch:vi.fn<typeof fetch>().mockResolvedValue(Response.json({...result,status:'failed'}))});
    expect((await client.generate(request)).status).toBe('failed');
  });
  it('rejects malformed and non-JSON responses', async () => {
    for (const response of [Response.json({}),new Response('unavailable',{status:503})]) {
      const client = new FortuneGateway({apiKey:'test',fetch:vi.fn<typeof fetch>().mockResolvedValue(response)});
      await expect(client.generate(request)).rejects.toBeInstanceOf(FortuneGatewayError);
    }
  });
  it('passes caller abort and client timeout without resending', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => new Promise((_resolve,reject)=> {
      if (init?.signal?.aborted) reject(init.signal.reason);
      else init?.signal?.addEventListener('abort',()=>reject(init.signal?.reason),{once:true});
    }));
    const client = new FortuneGateway({apiKey:'test',fetch:fetcher});
    const controller = new AbortController(); controller.abort();
    await expect(client.generate(request,{signal:controller.signal})).rejects.toThrow();
    await expect(client.generate(request,{timeoutMs:5})).rejects.toThrow('execution may still be running');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('rejects insecure origins and URLs that could leak credentials', () => {
    for (const baseUrl of ['http://example.com','https://user:pass@example.com','https://example.com/path']) expect(()=>new FortuneGateway({apiKey:'test',baseUrl})).toThrow();
  });
});