# FORTUNE//ACCEPT — phased build plan

ACCEPT is the decision point between IMPROVE/ASSURE and going live. IMPROVE proposes a change, ASSURE checks that it is safe, and ACCEPT decides whether it is allowed to ship: who can approve it, what evidence it needs, how far it can roll out and for how long.

Core rule: fixed rules decide, not an AI. Nobody can approve their own change. Every decision is kept permanently and can't be edited. Rolling back always needs less authority than going live.

## Step 1 — Change requests and acceptance rules
- Every change that could go live becomes a formal **change request**. It records the agent, version, candidate, who asked, the change type (prompt, model, routing, tool policy, and so on), the risk level (low / medium / high / critical / protected), how it will go live (shadow, canary or full), the traffic % requested, and a justification.
- **Acceptance rules** are versioned and set per risk level: which roles can approve, whether performance and assurance evidence are needed, the minimum assurance level, whether a person must approve, whether two people must approve, which rollout modes are allowed, how long evidence stays valid, and which change types are banned.
- Protected changes (logins, permissions, tenant isolation, billing, audit, rollback) are always refused.
- Page: /app/accept, which lists change requests and rules. Admins can add and retire rules.

## Step 2 — Acceptance engine, evidence and decisions
- A pure, deterministic engine runs 10 checks on each request: identity, version integrity, lineage, performance evidence, assurance evidence, policy compliance, authority, approval requirements, deployment eligibility and evidence freshness.
- Each check reports pass or fail with a reason, laid out as a table. There is no combined "safety score".
- Evidence is tied to the exact version, a fingerprint of its content and the rule version. If any of these change, or the evidence gets too old, it stops counting.
- Possible outcomes: APPROVE, REJECT, REQUEST_EVIDENCE, MANUAL_REVIEW, EXPIRED, SUPERSEDED, CANCELLED.
- Page: /app/accept/requests/$id, with the checks table, an evidence panel and a timeline of events.

## Step 3 — Human approvals and separation of duties
- Approvals are role-gated. The person who requested the change and the author of the candidate can never approve it.
- Two-person approval is supported where a rule asks for it.
- Every approval needs a written reason. An approval can be withdrawn before the change goes live.
- All approvals and decisions are permanent records.

## Step 4 — Deployment authorization (enforced in the database)
- When a request is authorized, the system issues a short-lived, signed **deployment authorization**. It covers exactly one version, agent and rollout mode, sets a maximum traffic %, carries an expiry (default 8 hours) and includes a fingerprint of the evidence it was based on.
- The existing go-live checks (making a version live, starting a rollout, starting a background test) will need a valid, unexpired authorization that matches, on top of the assurance approval.
- Once an authorization has been used it is marked consumed. If it expires, a new one is needed.
- Emergency rollback and disabling an agent stay allowed without any authorization. They are logged, and they can never override a safety block.
- Anything currently live gets a one-time "grandfathered" authorization, so nothing that runs today breaks.

## Step 5 — Governance envelope, "Why is this live?", control room and API
- **Governance envelopes** define, per agent, in advance which low- and medium-risk changes can be authorized automatically (L4 canary only) and within what limits. Any change outside the envelope goes to a person.
- A **"Why is this live?"** page for each live version shows its candidate, performance result, assurance result, the rule that allowed it, who approved it, the authorization, the rollout path, the current traffic and when it expires.
- An **acceptance control room** shows pending requests, decisions waiting for people, authorizations about to expire and overrides.
- **Time-limited exceptions**: every exception has an expiry and none can be permanent.
- Outside access: `GET /api/public/v1/accept/control` and `GET /api/public/v1/accept/versions/{id}/why`, both using an organisation-wide API key.

## Technical details
- New tables use an `accept_` prefix and include organization_id: accept_policies, accept_requests, accept_evidence, accept_decisions, accept_approvals, accept_authorizations, accept_envelopes, accept_exceptions, accept_events.
- Access rules: members can read; writes go through security-definer RPCs or service-role server functions. Decisions, approvals, events and evidence can't be changed after they are written (block_event_mutation), and changes are recorded by audit_row.
- The engine is a set of pure functions in src/lib/accept/engine.ts. Server functions live in src/lib/accept.functions.ts.
- Authorizations are signed with HMAC-SHA256 inside Postgres using pgcrypto and a secret held in the vault, and a `accept_authorization_valid()` check is added to agents_version_guard and the rollout/shadow insert triggers.
- Existing acceptance_policies / acceptance_decisions from IMPROVE (replay scoring) remain as performance evidence feeding ACCEPT; they are not renamed.
- Each step ends with a type check and a page load check, and AGENTS.md gets one new rule per step.
