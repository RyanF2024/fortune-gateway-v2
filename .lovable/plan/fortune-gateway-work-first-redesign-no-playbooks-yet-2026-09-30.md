# FORTUNE//GATEWAY — work-first redesign (no Playbooks yet)

Goal: change how the product is presented, from "AI infrastructure console" to "the execution layer between AI intent and AI outcome". The main path becomes Objective → Plan → Run → Result → Insight. Nothing that works today is removed, and no data is destroyed. Playbooks are not built; the screens only leave room for them later.

Decisions already made:
- **Look:** keep the current look (colours, mono labels, dark theme). Only the layout and wording change.
- **Improve, Assure, Accept and Governance** stay fully working, grouped under a "Control" menu section.
- **Build in three phases**, each checked before the next starts.
- **Saved work:** each goal and its plan is saved so it can be reopened and rerun. This is not a Playbook library.

## Phase 1 — Menu and naming

- A smaller side menu, following the brief's section 18:
  - **Home**
  - **Work:** Runs, History
  - **Intelligence:** Cost, Waste, Optimization (Improve), Evaluations
  - **Control:** Improve, Assure, Accept, Governance, Audit
  - **Models & Tools:** Providers, Models, Tools
  - **Developer:** API and keys, Logs (Runtime)
  - **Settings:** Organisation, Team, Billing, Profile, plus Admin for platform admins
- Setup wizard, Deployments, Fabric and Troubleshoot drop out of the menu. They stay reachable through Search (Ctrl K) and links on the pages.
- Pages use plain names (Run, Cost, Waste, Insight, Optimization) instead of internal terms. No page links are changed, so bookmarks keep working.
- No empty "Playbooks" or "Policies" pages are added.

## Phase 2 — Home becomes the Gateway Workspace

- **Home asks "What do you want Gateway to accomplish?"** It has a large goal box, example goals, an optional link or pasted text, and an optional output format. A collapsed "Advanced" section holds model preference, budget and constraints.
- **"Plan this work"** asks the built-in AI for a numbered plan in plain language, with an estimated time and cost. The estimate uses the org's real model prices.
- **Plan editor:** add, remove, reorder and rewrite steps, and change the output requirements. Advanced execution details stay hidden.
- **Run:** sends the plan through the existing runtime, so every run appears in Runs, Cost, Waste and billing as today. It shows live step progress, with technical details behind a toggle.
- **Result:** shows the output, what it cost, how long it took, the model used, and an "Insight" line. The insight uses the existing waste and savings rules, for example "cache could have saved $X".
- **History:** your saved goals and plans, with reopen, edit and run again. The old dashboard numbers move to a smaller strip below the goal box.
- **First-run demo:** the sample goal "Analyse a sample customer dataset" runs with one click.

## Phase 3 — Public landing page and pricing

- New headline: "Turn AI intent into efficient execution." Buttons: "Try Gateway Free" and "See how it works".
- Sections follow the brief's order: hero visual of goal → plan → run → result; Execution; Optimization; Control (boundaries); Intelligence (cost); Why Gateway; Pricing; and a "coming soon" Playbook preview that is clearly labelled.
- The copy follows the brief's wording and brand voice. Pricing keeps the same plan list and fees; only its presentation changes.
- Every public page gets updated titles and descriptions for search and link previews.

## Technical details

- **New table `work_objectives`:** organization_id, created_by, objective, inputs jsonb, output_pref, advanced jsonb, plan jsonb (steps), estimate jsonb, status, last_task_id, timestamps. It has GRANTs, and RLS lets members read and DEVELOPER+ (or the creator) insert and update. It is audited through `audit_row('work_objective')`. Migration is additive only.
- **Server functions** in `src/lib/work.functions.ts`, protected by `requireSupabaseAuth`:
  - `planObjective` calls the managed adapter (`openai/gpt-6-astra`, low effort, streamed server-side) with a strict JSON-shaped prompt. The output is validated with zod before saving.
  - `runObjective` calls the existing `/v1/ai/generate` path internally through the org's managed runtime. This records the ai_task so telemetry and billing stay the single source.
- **Insights:** reuse the pure functions in `src/lib/economics.ts`. No new calculation logic.
- **Files:**
  - Menu: `AppShell.tsx`.
  - Home: `app.index.tsx`, with new components in `src/components/work/`.
  - History: new route `app.history.tsx`.
  - Landing page: `routes/index.tsx` and `pricing.tsx`.
- **Records:** add one rule to AGENTS.md about objectives and their single runtime path, and add the three phases to roadmap.md.
- **Checks after each phase:** type check, build log, and a signed-in Playwright pass covering Home → Plan → Run → Result.
