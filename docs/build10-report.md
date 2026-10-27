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
- **C6 PASS (display)** — run reports carry generation time, 15-minute expiry and per-dependency fingerprints (run, attempts, outcomes, ASSURE, ACCEPT); a live recheck every minute and on focus shows an out-of-date banner naming what changed. Unreadable evidence is never shown as current. Freshness never authorises actions; governed actions re-check server-side.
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
- **F7 PASS (automated accessibility-tree pass, 2026-10-27)**: every decision-matrix cell is linked to its criterion row header and option column header (`headers`/`id`, `abbr` on long row headers) and carries hidden "criterion (critical), option:" text so the pair is read with the status and note even outside table mode; metric cards announce label, value and "Evidence state"; every evidence toggle has a contextual name and visible keyboard focus and opens with Enter; confirmations use Radix focus management. Checked signed-in on agent version comparison: 0 broken header links, no page errors. Not yet done: a manual NVDA/VoiceOver session by a person.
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

## First persistent interaction — ASSURE A1 (2026-10-27)
- Added the static, versioned `assure.check_run_version@1` command and trusted action renderer to the evidence report. Its strict command accepts only the task ID, not a client-selected version, handler, permission or approval.
- Each invocation reads the task under caller RLS, resolves `metadata.agent_version_id`, validates same-organisation/same-agent version membership and enforces existing DEVELOPER rights. Missing linkage blocks the action; the current live version is never substituted.
- Both the existing version-page check and Experience command reuse `src/lib/assure/version.server.ts`. Policy, contract, agent and reference read failures stop before inserting a decision. Existing immutable, audited `assure_decisions` remain the only decision store.
- A confirmation precedes each append-only automated A1 check. Pending submission disables repeat clicks; subsequent explicit reruns append new canonical decisions. No automatic recovery or background invocation is added.
- Shows the latest version verdict and refreshes assurance/experience views after success. The A1 check does not evaluate the run's output, rate an outcome, activate a version, issue ACCEPT authority, run inference or change invoices.
- Added 11 boundary tests alongside the 12 existing Experience tests: exact-version resolution, missing/inaccessible runs, tenant/agent mismatch, minimum role and role-read errors, unavailable policy evidence, strict action allowlist and canonical decision persistence. All 23 focused tests pass.
- Signed-in real-data check: all four existing runs lack agent-version linkage; the action rendered disabled with the truthful missing-version reason, and there were no page errors. A successful click/persist/reload on a real version-linked run remains **BLOCKED** until such a genuine run exists; no task metadata or evidence was fabricated and no inference was sent.
- Latest preview check: build OK. Remaining charts/publication and broader Build 10 acceptance are unchanged.
