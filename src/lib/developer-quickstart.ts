// Browser-safe documentation data; never import the server runtime into documentation.
export const GENERATE_URL = "https://fortune-gateway-app.lovable.app/api/public/v1/ai/generate";
export type SnippetLanguage = "curl" | "js" | "py";

export function generationSnippets(application = "your-application-slug") {
  const payload = JSON.stringify({ application, input: [{ role: "user", content: "Summarise this support ticket in one sentence: My invoice was charged twice." }], options: { timeout_ms: 90000, max_retries: 0 } }, null, 2);
  return {
    curl: `# Keep the key in your server's environment, not source control.\n# Use an existing application slug in the matching key environment.\ncurl --fail-with-body --max-time 130 '${GENERATE_URL}' \\\n  -H "Authorization: Bearer $FORTUNE_GATEWAY_KEY" \\\n  -H 'Content-Type: application/json' \\\n  --data-binary @- <<'JSON'\n${payload}\nJSON`,
    js: `// Node.js 22+ · server-side only · no package required\nconst apiKey = process.env.FORTUNE_GATEWAY_KEY;\nif (!apiKey) throw new Error("Set FORTUNE_GATEWAY_KEY on your server.");\n\nconst requestBody = JSON.stringify({\n  application: ${JSON.stringify(application)},\n  input: [{ role: "user", content: "Summarise this support ticket in one sentence: My invoice was charged twice." }],\n  idempotency_key: crypto.randomUUID(),\n  options: { timeout_ms: 90000, max_retries: 0 },\n});\n// Preserve requestBody for any deliberate retry of this logical request.\nconst response = await fetch(${JSON.stringify(GENERATE_URL)}, {\n  method: "POST",\n  headers: { Authorization: \`Bearer \${apiKey}\`, "Content-Type": "application/json" },\n  body: requestBody,\n  signal: AbortSignal.timeout(130000),\n});\nconst data = await response.json();\nif (!response.ok || data.status !== "completed") {\n  throw new Error(\`\${data.error?.code ?? data.status ?? response.status}: \${data.error?.message ?? "Execution did not complete"} (trace: \${data.trace_id ?? "unavailable"})\`);\n}\nconsole.log(data.output.map(message => message.content ?? "").join("\\n"));\nconsole.log({ taskId: data.id, traceId: data.trace_id, usage: data.usage, cost: data.cost });`,
    py: `# Python 3 · pip install requests · server-side only\nimport json\nimport os\nimport uuid\nimport requests\n\n# Preserve these exact bytes for any deliberate retry.\nrequest_body = json.dumps({\n    "application": ${JSON.stringify(application)},\n    "input": [{"role": "user", "content": "Summarise this support ticket in one sentence: My invoice was charged twice."}],\n    "idempotency_key": str(uuid.uuid4()),\n    "options": {"timeout_ms": 90000, "max_retries": 0},\n})\nresponse = requests.post(\n    ${JSON.stringify(GENERATE_URL)},\n    headers={\n        "Authorization": f"Bearer {os.environ['FORTUNE_GATEWAY_KEY']}",\n        "Content-Type": "application/json",\n    },\n    data=request_body,\n    timeout=(10, 130),\n)\ndata = response.json()\nif not response.ok or data.get("status") != "completed":\n    error = data.get("error", {})\n    raise RuntimeError(f"{error.get('code', data.get('status', response.status_code))}: {error.get('message', 'Execution did not complete')} (trace: {data.get('trace_id')})")\nprint("\\n".join(message.get("content", "") for message in data["output"]))\nprint({"task_id": data["id"], "trace_id": data["trace_id"], "usage": data["usage"], "cost": data["cost"]})`,
  } satisfies Record<SnippetLanguage, string>;
}

export const GENERATE_FIELDS = [
  ["application", "Required string", "Existing application slug, not its UUID; key scope and environment must match."],
  ["input", "Required message[]", "1–100 messages. Roles: system, user, assistant, tool. Content up to 100,000 characters per message. Tool replies require tool_call_id."],
  ["agent", "Optional string", "Existing active agent slug. Its recorded live version supplies defaults; omit model/effort/cache overrides when evaluating that configuration."],
  ["model", "Optional string", "Registered model identifier. Omit for agent or plan defaults; unsupported providers are not silently substituted."],
  ["idempotency_key", "Optional string", "1–200 characters, organisation-scoped. Reuse only with the identical serialized request body."],
  ["options.timeout_ms", "Optional number", "5,000–120,000 ms; default 90,000."],
  ["options.max_retries", "Optional integer", "0–3 provider retries; default 2. Quickstart sets 0 to avoid additional provider attempts."],
  ["options.reasoning_effort", "Optional enum", "low, medium, high, xhigh, max. Managed model only; BYOK returns a warning. Agent/plan defaults may apply."],
  ["cache", "Optional object", "{ enabled, ttl_seconds? }. Explicitly disable for uncached evaluation traffic; an agent may enable caching by default."],
  ["fallback_models", "Optional string[]", "Up to 3 registered identifiers in order. Policy-bound execution may disallow fallback."],
  ["required_capabilities", "Optional string[]", "Up to 10 registered capability tags; incompatible models fail validation."],
  ["tools / tool_choice", "Optional", "Up to 20 registered tool slugs; auto, none or required. Managed model only. The caller executes authorised tools; the Gateway does not execute them."],
  ["metadata", "Optional object", "Caller metadata. Never send credentials or unnecessary personal data."],
] as const;

export const GENERATE_ERRORS = [
  ["400", "INVALID_REQUEST", "Check JSON, required fields and supported option ranges."],
  ["401", "UNAUTHENTICATED", "Check that the API key exists, is active and has not expired."],
  ["403", "KEY_SCOPE_VIOLATION / ENVIRONMENT_MISMATCH", "Use an application within the key's scope and environment."],
  ["404", "APPLICATION_NOT_FOUND / AGENT_NOT_FOUND", "Use existing slugs in the key's organisation."],
  ["409", "IDEMPOTENCY_CONFLICT / IDEMPOTENCY_IN_PROGRESS", "Do not change the body for an existing key. A matching request may still be running."],
  ["429", "RATE_LIMITED", "Respect Retry-After (seconds). Limits are per API key."],
  ["503", "RECONCILIATION_REQUIRED", "Do not automatically resend: execution may have occurred but evidence persistence failed."],
  ["5xx", "Provider / availability errors", "Inspect error.code, error.retryable and trace_id; do not blindly retry unknown or partially delivered outcomes."],
] as const;