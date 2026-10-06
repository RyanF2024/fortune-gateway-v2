# Playbook optimization and polish

## Goal
Make Playbooks easier to improve and compare without bypassing their existing publishing, role, runtime, or audit rules.

## Build
1. **Improvement suggestions**
   - Derive evidence-based suggestions from recent Playbook runs: failed checks, unusually high cost or latency, and repeated step failures.
   - Show the evidence, expected benefit, and a direct action to start a draft from the relevant version.
   - Keep suggestions advisory; they never edit or publish a version automatically.

2. **Side-by-side version trials**
   - Add a trial runner that executes the same saved inputs against two published versions.
   - Reuse the normal Playbook runtime so each trial remains visible in run history, cost, billing, and agent totals.
   - Compare output, checks, cost, and time side by side; the user still chooses whether to create a draft or change the current version.

3. **Phone layouts and interaction polish**
   - Make Playbook navigation, action rows, editor fields, run progress, settings, agent pages, and control-room rows usable on narrow screens.
   - Add clear loading, empty, busy, and failure states without changing the existing visual system.
   - Preserve desktop density and horizontal tables where comparison requires it.

4. **Verification**
   - Recheck the Playbook list, detail, templates, agent pages, and Acceptance control room on desktop and phone widths.
   - Run targeted checks and confirm the preview builds cleanly.

## Technical details
- No new authorization path: existing role checks and row-level access remain authoritative.
- Trials use the existing `playbook_runs` lineage rather than a duplicate telemetry store.
- Improvement logic is deterministic and isolated in reusable Playbook analysis code.
- Published versions remain immutable; trials cannot publish or switch the live version automatically.
