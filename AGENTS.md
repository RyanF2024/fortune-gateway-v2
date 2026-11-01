<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules

- Read `src/AGENTS.md` before changing application code; it preserves the detailed architecture and security rules.
- Tenancy is organisations plus protected membership helpers; client-supplied IDs never grant access.
- Reuse canonical runtime tasks, executions, decisions, events, governance and billing; never create parallel ledgers.
- Fabric cutover is additive, disabled by default, ADMIN-controlled, and reserves worst-case exposure under a database row lock before every attempt.
- Build 03 safety gates remain independent; policy-bound workloads need independently verified managed-target proof before V2 can run, with no implicit fallback escape.
- Database evidence gates expansion and automatic pauses; browser state and AI output never authorise traffic.
- Context Fabric is an isolated metadata-only assembly service with no inference-runtime integration, because inspection must not alter production prompts or grant execution authority.
- Execution event sequence numbers are assigned by a database trigger under a per-task lock; producers never own ordering, so runtime and Context records cannot collide.
- Outcome evaluations are append-only rows linked to canonical tasks/attempts; status and conclusion are separate and missing evidence is never a pass, because technical success is not outcome success.
- ELI uses bounded on-demand canonical evidence and immutable metadata on IMPROVE candidates; executable proposals remain unchanged and ELI candidates cannot enter replay/approval/version-save paths, because advisory repetition is not proof of safe removal or release authority.
- ELI outcome requirements are append-only versions on existing acceptance policies; recommendation snapshots reference the exact version and canonical dimensions, because criteria changes must never re-judge historic proposals silently.
- Fabric safety uses the existing execution policy's explicit supplied-message destination contract, one attempt and no automatic recovery; permanent canonical exposure survives closure because unknown remote costs must not disappear from budget enforcement.
- Strict Fabric managed execution uses the Gateway SDK with zero transport retries and verified completion/usage; V2 adapter defaults remain unchanged except partial-output recovery is terminal, because replay cannot erase delivered content.
- ELI hybrid options are bounded canonical target/policy/attempt evidence attached to existing advisory recommendation snapshots; historical privacy checks and cached readiness never authorise dispatch because eligibility must be independently revalidated.
- A partial unique index on canonical Fabric attempts is the durable single-send claim; duplicate workers return without closing or failing the owner's task, because request correlation alone cannot prevent double dispatch.
- Fabric rechecks cancellation, absolute deadline and unchanged model/transport/permit at the final send boundary; ADMIN rule edits use version comparisons because admission latency and concurrent edits must not reuse stale authority.
- Fabric attempt inspection projects metadata-only completion certainty and held exposure into run detail; unknown cost is never displayed as a confirmed zero charge.
- Binary feedback is atomically projected by an application-owned trigger into append-only canonical outcome evidence; technical and fulfilment passes are both required, because thumbs up is not a one-star rating and human opinion alone is not execution proof.
- Economics UI/API and ELI share canonical outcome cost aggregation, including unknown Fabric exposure; ratings affect reporting only and never mutate usage invoices or reservations.
- Experience Fabric uses static renderer/interaction/action registries and validates specs on server and client; run-bound commands re-resolve the exact recorded agent version under caller RLS and invoke governed ASSURE or ACCEPT submission handlers, because display specs never grant authority, choose arbitrary handlers, activate versions or prove run outcomes.
- Experience ACCEPT submission uses a SECURITY INVOKER transaction with a per-run lock and unique canonical request source; explicit current ASSURE APPROVE and active policy are rechecked for zero-traffic SHADOW agent-configuration review only, because retries must not duplicate requests and submission must never evaluate, vote, issue permits or enable execution.
- Experience decision matrices and metric grids use registered, versioned, byte-bounded display-only schemas with client validation; the agent-version matrix projects exact recorded ASSURE evidence and leaves unloaded outcome/release eligibility unknown, because display results never authorise release or turn missing costs into zero.
- Improve candidate experiences compare the candidate's recorded baseline with exact-bound ASSURE and canonical paired replay/evaluation evidence through member-scoped reads; incomplete pairs, failed costs and missing timings stay unknown, because technical completion and fixed-rule replay verdicts cannot prove required outcome preservation or release authority.
- Build 11 replay samples only runs of the exact baseline version, sends a hard output-token cap and reserves worst-case spend at that cap and claims each send once in the database before any provider call, and records replay-bound append-only outcome rows; recommendations are advisory (`authorises: false`) and missing fulfilment or cost evidence yields Insufficient evidence, because replay must never promote or treat unknowns as passes.
- Replay fulfilment: blind human PASS/FAIL per replayed answer (fulfilment v2, HUMAN) against the candidate's exact criteria version, enforced by replay_outcome_guard; proposer and replay starter can't judge; failed sends count as FAIL, because judgement must be independent and technical failure can't fulfil.
- Build 12 decision evidence is a pure read-only reconstruction (src/lib/governance/reconstruct.ts) over canonical task/routing/attempt/permit/policy/ASSURE/outcome/event rows read under caller RLS; evidence quality is separate from operational status and `grantsAuthority: false`, because a governance view must explain authority, never confer or remove it.
- Governance overview and permitted-runs are read-only projections (src/lib/governance/overview.ts) under caller RLS; a run counts as permitted only when its attempt recorded a permit id, and rule versions come from that recorded evidence or the permit's ACCEPT decision, never from today's rules, because historical authority must not be reconstructed from current state.
- Governance rule-change monitoring is an AFTER INSERT trigger on `audit_events` writing append-only, ADMIN-readable `governance_alerts` with only canonically linked pending requests/failed runs; it never blocks the rule change, because monitoring must be automatic yet never confer or remove authority.
- Rule-change impact preview (`previewRuleChangeImpact`, ADMIN, read-only) shares `impactScope` linkage rules with the `flag_rule_change_impact` trigger; it never blocks or authorises the save, because preview and post-save alerts must agree without becoming a gate.
- Generate API documentation uses browser-safe shared snippet data and the existing public runtime path; documentation never imports runtime handlers or executes paid calls, because examples must not change execution authority or leak server dependencies.
- The standalone SDK lives in packages/sdk, uses standard fetch and the canonical public generation endpoint with no automatic retries; it cannot grant governance authority and is released independently of the web app.
- Invite delivery uses admin-authorised canonical invitations and auth email links; the public acceptance page delegates membership to accept_invitation under caller RLS, because a link or browser state must never grant workspace access.
- Invite-only account registration is enforced separately from customer organisation creation; authenticated users may create only self-owned customer workspaces under RLS, with tenant type and billing privileges forced by the existing guard.
