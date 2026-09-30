# Roadmap to public launch (FORTUNE//GATEWAY)

Decisions made: **public self-serve launch** (anyone can sign up), **real payment collection**, and **finish remaining features before launch**. The platform is already functionally broad — the work below is ordered so nothing blocks launch at the end.

## Phase A — Finish feature work (as already planned)

- **Assure step 4:** protected evaluators/datasets, snapshots, adversarial suite, behaviour diff.
- **Assure step 5:** continuous monitoring, drift, incidents, assurance control room, outside API.
- **Playbooks:** optimization suggestions + version experiments; then the polish pass (mobile, motion, empty/loading states).
- Each item keeps its own checks (type check, build log, signed-in click-through) as before.

## Phase B — Security hardening (must be zero before public launch)

Run a fresh security scan, then fix **all critical findings**, including these known ones:

- App-scoped API keys can cancel / read tasks of **other apps** in the same org — task routes must check application scope, not just organization.
- Workspace members can send fabricated assistant messages and choose message roles — message writes must be constrained to the system, not client-supplied.
- Agent instructions can be replaced by anyone in an org path — tighten who may update agent instructions/prompt fields.
- Signed-in users can read every `billing_meters` / `billing_price_rules` row — restrict catalogue tables to what the UI actually needs.
- Workspace admin can reach paid-tier AI routing without a real subscription — tie tier routing to actual billing state once payments land.

Then re-scan until zero unresolved critical findings. A couple of pre-existing warnings are acceptable behind sign-in; criticals are launch blockers.

## Phase C — Real billing

- Enable the built-in payments integration (a paid Lovable plan is required; I'll run the provider eligibility check first — Stripe fits a digital/SaaS product, and I'll confirm the seller country with you at that point).
- Map each tier (FREE, BUILD, PRO, ASSURE, ENTERPRISE) to a real subscription price; Enterprise stays "talk to us".
- Wire the provider webhook so a successful subscription event **sets the org's plan** through the existing `choose_plan` path — the webhook becomes the one writer of billing state.
- Gate tier routing on real subscription status: until a subscription is active, orgs run on the Free tier policy.
- Portal page: checkout, manage/cancel subscription, show real invoices.
- Keep current behaviour unchanged: usage metering, monthly draft invoices, platform-fee rates, BYOK shown-not-charged.

## Phase D — Self-serve onboarding

- Open sign-up for new users (email confirmation flow; review whether Google sign-in should be added at launch).
- Landing → sign up → create organisation → guided first steps: this already exists (Setup wizard) but must work for a brand-new self-serve user with no seeded data.
- First-run experience: the sample goal "Analyse a sample customer dataset" must work with one click on a fresh account; free tier must include enough credit to try it (decide the trial allowance).
- Fix known gap: the Home 24-hour cost strip showing $0 incorrectly.

## Phase E — Launch polish and operations

- Public pages: final SEO pass on landing/pricing (titles, descriptions, sitemap, link previews).
- Documentation: quick-start for new users (API keys, first call, limits), error-code reference, and a public status/support contact.
- Polish pass across the app for mobile, empty/loading states (folded into the Playbooks polish work).
- Cost safety: spending caps per account on the managed runtime, so a new user cannot run up a large bill.
- Operational checks: rate limits confirmed working end-to-end, audit trail intact, backups awareness, no test data shipped to production.

## Phase F — Launch

- Final end-to-end pass: fresh sign-up → organisation → tier checkout → API key → runtime call → telemetry → invoice.
- Re-run security scan; publish publicly.
- Post-launch: continue Improve/Playbook feature work.

## Technical notes

- Billing writes remain single-writer: the provider webhook (a server route under `/api/public/webhooks/...`) is the only path that changes a customer org's plan; everything else stays record-only.
- Security fixes stay additive and follow existing patterns (scope checks in the runtime, RLS tightening, service-role-only writes already in place).
- No data migration is needed for Phases A, B, E; Phase C adds payment-provider state (plan/subscription mapping) as a small additive migration.
