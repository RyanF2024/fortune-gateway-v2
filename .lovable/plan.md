# Playbook layer

A Playbook is a saved, versioned way of doing a type of work: its purpose, inputs, steps, model preference, expected output and how results are judged. Every Playbook run goes through the existing Gateway runtime, so runs, cost, waste and billing stay in one place.

## Built now (brief phases 1–5 and 7)
1. Foundation: playbooks, immutable published versions (one editable draft at a time), runs linked to existing runtime tasks. Members read; developers edit; runs written only by the server.
2. Playbooks page (cards, search, archived filter), create, duplicate, archive/restore.
3. Detail page tabs: Overview, Run, Edit draft, Versions, Runs.
4. Edit draft: purpose, inputs (text / long text / number / link), steps (reorder, enable, per-step instruction, model: auto or a registered model), output format, evaluation rules.
5. Publish, version history with side-by-side changes, roll back to any earlier published version, start a new draft from any version.
6. Run: input form, steps run one by one through the runtime with live progress, result, cost, time, and evaluation results (fixed rules — contains / must not contain / length / valid JSON / max cost / max time).
7. Run history with pass rate, average cost and time per version.
8. Home: "Save as Playbook" after a result (creates a draft to review, never auto-published) and a short list of Playbooks to run.

## Later (brief phase 6 and 8)
- Optimization suggestions from run history (fixed rules, evidence shown, user creates the new version), experiments comparing versions.
- Polish pass: motion, mobile, empty/loading states.

## Not built (per brief)
Marketplace, sharing, ratings, autonomous agents, graph editor, automatic Playbook changes or promotion, hidden model switching, fake governance.

## Technical
- Tables: playbooks, playbook_versions (configuration jsonb holds inputs/steps/outputs/evaluations — versions are snapshots, so separate child tables would duplicate them), playbook_runs (step_results jsonb referencing ai_tasks ids — no duplicate telemetry).
- Publish / rollback via security-definer RPCs; trigger blocks edits to published versions and direct current_version changes.
- Server fns in src/lib/playbooks.functions.ts: startPlaybookRun, runPlaybookStep (one runtime call per step via runRequest preAuth, 'workspace' application, metadata playbook ids), createPlaybookFromObjective. Pure evaluator in src/lib/playbooks/evaluate.ts.
