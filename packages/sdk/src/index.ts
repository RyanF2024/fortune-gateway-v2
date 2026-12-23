export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';
export interface ToolCall { id: string; name: string; arguments: string }
export interface InputMessage { role: MessageRole; content: string; tool_calls?: ToolCall[]; tool_call_id?: string }
export interface GenerateOptions extends Record<string, unknown> {
  timeout_ms?: number;
  max_retries?: number;
  reasoning_effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
}
export interface GenerateRequest {
  application: string; agent?: string; input: InputMessage[];
  tools?: string[]; tool_choice?: 'auto' | 'none' | 'required';
  options?: GenerateOptions; model?: string; fallback_models?: string[];
  required_capabilities?: string[]; provider?: string; routing_policy?: string;
  metadata?: Record<string, unknown>; idempotency_key?: string;
  cache?: { enabled: boolean; ttl_seconds?: number };
}
export interface APIErrorDetail { code: string; message: string; retryable?: boolean }
export interface GenerateResponse {
  id: string; object: 'ai.response'; status: 'completed' | 'failed' | 'timeout' | 'cancelled';
  model: { id: string; name: string } | null; provider: { id: string; name: string } | null;
  output: Array<{ role: string; content: string; tool_calls?: unknown[]; [key: string]: unknown }>;
  usage: { input_tokens: number; output_tokens: number; total_tokens: number };
  cost: { amount: number; currency: 'USD' }; latency_ms: number | null;
  trace_id: string; cache_hit?: boolean; idempotent_replay?: boolean; error?: APIErrorDetail;
}
export interface ClientOptions { apiKey: string; baseUrl?: string; fetch?: typeof globalThis.fetch }
export interface RequestOptions {
  signal?: AbortSignal; timeoutMs?: number;
  /** Single-use delegation token for first-party product applications, sent as X-Gateway-Delegation-Token. Sign it on your server; never ship the signing key to a browser. */
  delegationToken?: string;
}

export class FortuneGatewayError extends Error {
  readonly name = 'FortuneGatewayError';
  constructor(message: string, readonly status: number, readonly code: string, readonly traceId: string | null,
    readonly retryable: boolean | undefined, readonly retryAfter: string | null, readonly taskId: string | null) { super(message); }
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function text(value: unknown): string | null { return typeof value === 'string' ? value : null; }
function isResponse(value: unknown): value is GenerateResponse {
  const v = record(value);
  const usage = record(v?.['usage']);
  const cost = record(v?.['cost']);
  return Boolean(v && v['object'] === 'ai.response' && typeof v['id'] === 'string' && typeof v['trace_id'] === 'string'
    && ['completed', 'failed', 'timeout', 'cancelled'].includes(String(v['status'])) && Array.isArray(v['output'])
    && usage && ['input_tokens', 'output_tokens', 'total_tokens'].every(k => typeof usage[k] === 'number' && Number.isFinite(usage[k]))
    && cost && typeof cost['amount'] === 'number' && Number.isFinite(cost['amount']) && cost['currency'] === 'USD');
}

/** Server-side only. Never expose an API key in browser code. Generation is never automatically retried. */
export class FortuneGateway {
  #apiKey: string;
  #base: URL;
  #fetch: typeof globalThis.fetch;
  constructor(options: ClientOptions) {
    if (!options.apiKey.trim()) throw new TypeError('An API key is required.');
    this.#apiKey = options.apiKey;
    this.#base = new URL(options.baseUrl ?? 'https://fortune-gateway-app.lovable.app');
    if (this.#base.username || this.#base.password || this.#base.search || this.#base.hash || this.#base.pathname !== '/') throw new TypeError('baseUrl must be an origin without credentials, path, query or fragment.');
    if (this.#base.protocol !== 'https:' && !(this.#base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(this.#base.hostname))) throw new TypeError('HTTPS is required except for localhost.');
    this.#fetch = options.fetch ?? globalThis.fetch;
  }
  async generate(request: GenerateRequest, options: RequestOptions = {}): Promise<GenerateResponse> {
    if (options.timeoutMs !== undefined && (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0)) throw new TypeError('timeoutMs must be positive.');
    const controller = new AbortController();
    const abort = () => controller.abort(options.signal?.reason);
    if (options.signal?.aborted) abort();
    else options.signal?.addEventListener('abort', abort, { once: true });
    const timer = options.timeoutMs === undefined ? undefined : setTimeout(() => controller.abort(new DOMException('Client timeout; execution may still be running.', 'TimeoutError')), options.timeoutMs);
    try {
      const response = await this.#fetch(new URL('/api/public/v1/ai/generate', this.#base), {
        method: 'POST', headers: { Authorization: `Bearer ${this.#apiKey}`, 'Content-Type': 'application/json', ...(options.delegationToken ? { 'X-Gateway-Delegation-Token': options.delegationToken } : {}) },
        body: JSON.stringify(request), signal: controller.signal, redirect: 'error',
      });
      let body: unknown;
      try { body = await response.json(); } catch {
        throw new FortuneGatewayError('The gateway returned a non-JSON response.', response.status, 'INVALID_RESPONSE', response.headers.get('X-Trace-Id'), undefined, response.headers.get('Retry-After'), null);
      }
      const envelope = record(body);
      const error = record(envelope?.['error']);
      if (!response.ok) throw new FortuneGatewayError(text(error?.['message']) ?? `Gateway request failed (${response.status}).`, response.status,
        text(error?.['code']) ?? 'HTTP_ERROR', text(envelope?.['trace_id']) ?? response.headers.get('X-Trace-Id'),
        typeof error?.['retryable'] === 'boolean' ? error['retryable'] : undefined, response.headers.get('Retry-After'), text(envelope?.['id']));
      if (!isResponse(body)) throw new FortuneGatewayError('The gateway returned an invalid response envelope.', response.status, 'INVALID_RESPONSE', response.headers.get('X-Trace-Id'), undefined, null, text(envelope?.['id']));
      return body;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      options.signal?.removeEventListener('abort', abort);
    }
  }
}