# BUILD 10 — Experience Fabric foundation report

## Summary
One bounded vertical slice: the **run evidence report** on run detail (`/app/runs/$id`). No migration, no new tables, no persistent actions, no publication, no LLM call.

Lifecycle: canonical `ai_tasks` / `ai_executions` / `outcome_evaluations` read as the caller under RLS → deterministic spec (`buildRunExperience`) → server-side `validateSpec` → client re-validates → trusted renderers (report, table, evidence) → local sort/filter only.

## Files
- `src/lib/experience/contracts.ts`: static capability, renderer and interaction registry; spec v1 Zod schema; size limits.
- `src/lib/experience/build.ts`: deterministic builder that separates result state from outcome state.
- `src/lib/experience/experience.functions.ts`: authenticated, read-only server function.
- `src/components/gateway/ExperienceView.tsx`: trusted renderers plus a blocked state.
- `src/lib/experience/contracts.test.ts`: 12 tests.
- `src/routes/_authenticated/app.runs.$id.tsx`: shows the panel.

## Disclosure
- The spec never contains the input prompt, event payloads, credentials or dispatch internals.
- Output is clipped plain text and labelled as unverified model text.
- Unknown Fabric cost is shown as `unknown`, never as zero.
- Evidence links must be internal `/app/...` paths.

## Checklist
- **A1–A6 PASS**
  - Builds 01–09 status comes from the existing reports; Builds 03–09 are still conditional.
  - Reuses canonical records and `classifyOutcome`.
  - No duplicate platform, and no migration.
- **B1–B8 PASS**
  - Unknown kinds and extra fields (for example `approved:true`) are rejected.
  - Undeclared row fields, `javascript:` links and oversized specs are rejected.
  - Nothing is evaluated as code.
- **C1–C5 PASS**
- **C6 PARTIAL**
  - Unavailable results are handled.
  - Revocation and staleness are not modelled.
- **C7 PASS**
- **D1–D3, D5, D6, D8 PASS**
  - Data is read as the user under RLS.
  - The query cache is keyed by task, inside the signed-in session.
- **D4 PASS** (same session-scoped cache).
- **D7 NOT APPLICABLE**: nothing is persisted.
- **E1, E2, E8, E9 PASS**
- **E3–E7 NOT APPLICABLE**: no protected or persistent actions exist in v1.
- **F1–F6 PASS**
- **F7 PARTIAL**: labelled controls, `aria-sort` and keyboard buttons are in place, but there has been no assistive-technology audit.
- **F8 PASS**
- **G1–G6 NOT APPLICABLE**: there is no persistence or publication.
- **H1, H2 NOT APPLICABLE**: read-only viewing emits no lifecycle events.
- **H3, H6, H7 PASS**
- **H4, H5 PASS**: no production-changing capability was added.
- **I1–I7 PASS**
  - 243/243 tests pass and the type-check is clean.
  - The signed-in Playwright check rendered the report on a real run and showed no page errors.
- **J1–J7 PASS**: Build 11 not started.

## Limitations / next
- Charts, calculators, comparison views, ACCEPT-gated actions, Playbook start and publication are not built. They need typed action contracts with existing server handlers.
- The canary is still blocked by the missing ACCEPT policy and two human votes.
