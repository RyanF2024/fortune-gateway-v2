// Canonical capability vocabulary (mirrors the `capabilities` table seed) and the explicit
// legacy-name mapping. Legacy arrays (models.capabilities, node_capabilities) keep their meaning;
// this module is the single normalization boundary into canonical keys.
export const CANONICAL_CAPABILITIES = [
  "TEXT_GENERATION", "REASONING", "CODE_GENERATION", "VISION", "AUDIO_INPUT", "STRUCTURED_OUTPUT",
  "FUNCTION_CALLING", "TOOL_CALLING", "EMBEDDINGS", "LONG_CONTEXT", "MULTILINGUAL", "STREAMING",
  "BATCH", "OFFLINE_EXECUTION", "LOCAL_EXECUTION", "LOW_LATENCY",
] as const;
export type CapabilityKey = (typeof CANONICAL_CAPABILITIES)[number];

const LEGACY: Record<string, CapabilityKey> = {
  text: "TEXT_GENERATION", chat: "TEXT_GENERATION", completion: "TEXT_GENERATION",
  reasoning: "REASONING",
  code: "CODE_GENERATION",
  vision: "VISION", image_input: "VISION",
  audio: "AUDIO_INPUT",
  json: "STRUCTURED_OUTPUT", json_mode: "STRUCTURED_OUTPUT", structured_output: "STRUCTURED_OUTPUT",
  function_calling: "FUNCTION_CALLING", functions: "FUNCTION_CALLING",
  tools: "TOOL_CALLING", tool_calling: "TOOL_CALLING",
  embeddings: "EMBEDDINGS", embedding: "EMBEDDINGS",
  long_context: "LONG_CONTEXT",
  multilingual: "MULTILINGUAL",
  streaming: "STREAMING", stream: "STREAMING",
  batch: "BATCH",
  offline: "OFFLINE_EXECUTION",
  local: "LOCAL_EXECUTION",
  low_latency: "LOW_LATENCY",
};

const CANON = new Set<string>(CANONICAL_CAPABILITIES);

/** Map one legacy or canonical name to a canonical key; unknown names return null (never guessed). */
export function normalizeCapability(name: string): CapabilityKey | null {
  const raw = name.trim();
  if (CANON.has(raw.toUpperCase())) return raw.toUpperCase() as CapabilityKey;
  return LEGACY[raw.toLowerCase()] ?? null;
}

/** Normalize a list; unknown names are reported, not dropped silently. */
export function normalizeCapabilities(names: readonly string[]): { keys: CapabilityKey[]; unknown: string[] } {
  const keys = new Set<CapabilityKey>(); const unknown: string[] = [];
  for (const n of names) { const k = normalizeCapability(n); if (k) keys.add(k); else unknown.push(n); }
  return { keys: [...keys].sort(), unknown };
}
