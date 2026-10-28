# Generate API developer quickstart

Interactive documentation: `/docs/api/generate`. Personalised snippets: **API & keys** → select an application → **Send your first request**.

## Endpoint and authentication

`POST https://fortune-gateway-app.lovable.app/api/public/v1/ai/generate`

`/v1/ai/generate` is shorthand; no alias is configured. Set `FORTUNE_GATEWAY_KEY` in your server's secret environment. Never embed it in browser/mobile code, source control, screenshots or logs. Create an application and API key in matching environments; prefer an application-scoped key. DEVELOPMENT is environment isolation, not free inference.

```bash
curl --fail-with-body --max-time 130 \
  'https://fortune-gateway-app.lovable.app/api/public/v1/ai/generate' \
  -H "Authorization: Bearer $FORTUNE_GATEWAY_KEY" \
  -H 'Content-Type: application/json' \
  --data-binary @- <<'JSON'
{
  "application": "your-application-slug",
  "input": [{"role": "user", "content": "Summarise this support ticket: My invoice was charged twice."}],
  "options": {"timeout_ms": 90000, "max_retries": 0}
}
JSON
```

This request is real and metered. The web reference includes copyable Node.js 22+ (native fetch, no dependency) and Python 3 (`requests`) versions with missing-key and execution-error handling. No SDK is required or implied.

## Request contract

- `application`: required existing slug, not UUID. No gateway UUID is needed.
- `input`: 1–100 messages; role is system/user/assistant/tool. Content is at most 100,000 characters per message and must be nonempty except assistant tool calls. Tool messages require `tool_call_id`.
- `agent`: optional active agent slug. To gather exact-version evidence, use a legitimately activated agent and omit model, effort and cache overrides; the recorded live version supplies defaults.
- `model`: optional registered identifier; omit for agent/plan defaults.
- `options.timeout_ms`: 5,000–120,000; default 90,000.
- `options.max_retries`: integer 0–3; default 2. Examples set 0 to avoid additional provider attempts.
- `options.reasoning_effort`: low/medium/high/xhigh/max; managed only. BYOK warns rather than applying it; agent/plan defaults can apply.
- `idempotency_key`: optional 1–200 character organisation-scoped identifier. Preserve the exact serialized body for deliberate retries.
- `cache`: `{enabled, ttl_seconds?}`; agent defaults may enable cache. Disable explicitly for uncached evaluations.
- `fallback_models`: up to 3 registered identifiers; policy-bound execution may disallow fallback.
- `required_capabilities`: up to 10 tags; `tools`: up to 20 registered slugs; `tool_choice`: auto/none/required. Native tool calling is managed-only; callers execute authorised tools, not the Gateway.
- `metadata`: optional caller metadata; avoid credentials and unnecessary personal data.

Do not rely on arbitrary option names: accepting an options object does not imply every provider-specific option is implemented. In particular, this public endpoint does not expose the replay-only hard output-token cap.

## Response handling

Generation waits synchronously. Check both HTTP status and `status === "completed"` before consuming `output`. The `ai.response` object includes:

- `id`: canonical task UUID; `trace_id`: investigation correlation.
- `status`: lowercase; terminal values completed/failed/timeout/cancelled.
- `model`, `provider`: selected `{id,name}` or null.
- `output`: assistant message array; `usage`: input_tokens/output_tokens/total_tokens.
- `cost`: reported execution `{amount,currency:"USD"}`, not a customer invoice or payment receipt.
- `latency_ms`; optional `cache_hit`, `idempotent_replay`, `error`.

Technical completion alone is not verified fulfilment. Unknown exposure or missing cost evidence must be inspected in canonical evidence views rather than inferred from a displayed amount.

## Recovery and errors

Errors normally use `{object:"error",error:{code,message,retryable},trace_id}`; task-specific errors may include `id`, and unexpected failures can omit `retryable`. The response carries `X-Trace-Id`.

- 400 INVALID_REQUEST: fix JSON/field ranges.
- 401 UNAUTHENTICATED: missing/invalid/revoked/expired key.
- 403 scope/environment mismatch or inactive entities: fix configuration; do not bypass approval.
- 404 APPLICATION_NOT_FOUND/AGENT_NOT_FOUND: use existing tenant slugs.
- 409 IDEMPOTENCY_CONFLICT: same key with different bytes; IDEMPOTENCY_IN_PROGRESS: matching run still running.
- 429 RATE_LIMITED: obey Retry-After (seconds); limits are per key.
- 503 RECONCILIATION_REQUIRED: **never automatically resend**, because execution may have happened before evidence persistence failed.
- Provider/availability errors: inspect code, retryable and trace ID; do not blindly retry uncertain/partial delivery.

`GET /api/public/v1/ai/tasks/{id}` reads persisted state plus ordered attempts with the same key and scope. You must already know the ID: generate does not provide an initial asynchronous handoff. `POST /api/public/v1/ai/tasks/{id}/cancel` requests cancellation, not a guarantee of zero incurred cost.

For a deliberate retry reuse the exact body and idempotency key. A terminal recorded run returns `idempotent_replay:true`; an in-progress one returns 409. Do not claim blanket exactly-once delivery. A client timeout/disconnect does not prove execution stopped.

## Authority and billing boundaries

API keys authenticate; they do not grant ASSURE approval, ACCEPT permits, target readiness or execution-policy overrides. Runs use canonical telemetry/metering and existing billing where applicable. Budget alerts are soft thresholds, not universal hard spending stops. Payment collection remains separate.

Verification of this documentation must not send paid inference without explicit authorisation.