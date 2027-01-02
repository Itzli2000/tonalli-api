# Tonalli: design document

Date: 2026-12-18 · Author: Itzli Molina, with Claude · Status: approved (2026-12-18)

Source documents (private):
- Analysis: https://claude.ai/artifact/6pYrrhvA9oaa823832MzyU
- Current manual dashboard (Progreso Fitness): https://claude.ai/artifact/4STyxYBpmYRpGNQH3SyzVj

**Changes after approval:**
- 2026-12-19: everything in the repositories is written in English (docs, README, comments, API messages, commits and PRs). Only the app's user-facing text stays in Spanish (Mexico). Replaces the language rule in section 8.
- 2026-12-18: text generalized so the repo can be public: stages use generic kinds (deficit, transition, maintenance, other), the weight limit alert has generic text, the limit is set by the user, and there are no medication names or personal data.
- 2026-12-18: the decisions in section 11 were resolved in the tech spec (`docs/specs/2026-12-18-tonalli-tech-spec.md`) and in ADRs 0001 to 0005 (`docs/adr/`). The API lives on `api.tonalli.codigo-obsidiana.dev` and moves to Railway Hobby **at the start of M3**, not M4 (ADR-0002); the session is stored in Postgres, not in a JWT (ADR-0003); the Hevy job lives inside the API; charts use visx.
- 2026-12-18: two repositories (`tonalli-api` and `tonalli-web`) instead of a monorepo, like factorai-core and factorai-app; the frontend's types are generated from the API's OpenAPI document. The web app uses `@codigo-obsidiana/design-tokens` and `@codigo-obsidiana/themes` to follow the Código Obsidiana visual style. See sections 8, 9 and 11.

## 1. Why this project exists

The main goal is to **learn backend and infrastructure** to become full stack. I am strong on the frontend; at work the backend is written by Claude Code on autopilot and I do not really understand what it does. This project exists to break that.

The product is the pretext: turn the manual Progreso Fitness dashboard into a real application that feeds itself from Apple Health, Hevy and Renpho and can be explored.

Secondary: the project feeds a series of posts on Código Obsidiana, and the code can be made public.

## 2. What success looks like

- Version 1 runs in the cloud, works from the phone and updates itself.
- **Itzli can explain every piece of the backend without help**: how data arrives, how it is stored, how it is served, how it is deployed and what happens when something fails.

## 3. Goals, non-goals and anti-goals

**Goals (version 1)**
1. Automatic collection from Apple Health (Health Auto Export), Hevy (API) and Renpho (CSV uploaded from the app).
2. Full history from the first data point that exists (August or September 2025; the data will tell).
3. Our own API that computes and serves everything; the frontend only draws.
4. Explorable React app: change period, compare periods, drill into detail.
5. In the cloud with login, usable from the phone.
6. Data rules written down and applied by the server (section 7).

**Non-goals (for now)**
- Multi-user. The app is for one person. The schema should not close that door (section 8), but it is not built.
- Native iPhone app, writing data back to Apple Health, Electron.

**Anti-goals (failure even if it works)**
- Ending up with a backend Itzli does not understand.
- Tokens, keys or real health data in the repository.
- Numbers that do not match the manual dashboard without a written reason.

## 4. Scope by version

**Version 1**
| Feature | What it teaches |
|---|---|
| Period selector and comparison between periods | Queries with filters and SQL aggregations |
| Stages of the process (for example, deficit, transition, maintenance) and comparison between stages | Modeling our own data, CRUD |
| Exercise detail: progression, estimated 1RM, records | Calculations over Hevy data |
| Weekly volume per muscle group | Joining tables |
| Status of each source (last data received from Health, Hevy, Renpho) | Monitoring |
| Weight limit alert with the 3-to-4-week rule, inside the app | Business rules on the server |
| Everything the manual dashboard already has (section 6) | Baseline |
| If time allows: relationships between metrics; workout calendar and streaks | Analysis / frontend |

**Version 2:** other metrics Health already has that version 1 does not use (blood oxygen, respiratory rate, wrist temperature, time in daylight, HRV RMSSD) and maps of walking and running routes; automatic weekly summary and alerts (email or notification); meal logging in the app (photos and counts); possible migration of the API to AWS as a learning milestone.

**Version 3:** AI: chat with the data, a coach that reviews the week, editing Hevy routines from the app through its API, a discomfort log. Rule: **the AI proposes and the user approves**; it never writes to Hevy without confirmation. The app alerts, it does not prescribe: medical decisions are made with the doctor.

## 5. How we work (small PRs with active review)

Claude writes the code in small PRs; Itzli reviews them, understands them and asks questions. So this does not turn into the day job's autopilot (anti-goal), every PR follows these rules:

- **One concept per PR** and small size (as a guide, under ~200 lines of hand-written code, not counting generated code).
- **The PR description teaches:** what it does, why this way, which alternative was discarded and which new concepts appear, with links to the official documentation.
- **Comprehension questions:** each PR includes 2 or 3 questions about its own code ("what happens if Hevy answers 429 here?"). Itzli answers them in the PR before approving. If he cannot answer one, the PR is not approved until it is clear.
- **Itzli approves and merges**; Claude never merges.
- **Now and then Itzli drives:** when something fails in production or a test breaks, Itzli diagnoses first with guidance, before Claude proposes the fix.
- Each 1-to-2-hour session ends with something working and a **learning note** in `docs/learnings/YYYY-MM-DD-topic.md`. *Changed 2026-12-20: Claude drafts it and Itzli reads and corrects it in the PR, instead of Itzli writing it.*

**Post series for Código Obsidiana:** the learning notes, the PRs and their numbers (sessions, PRs, real Railway costs) are the raw material. The blog already publishes case studies with concrete figures, in English and Spanish, 5 to 10 minutes long; this series follows that format and is labeled as a series from the first post. Posts use made-up numbers (or it is decided per post) and **never mention personal medical data**.

## 6. What already exists and gets replicated

From the manual dashboard (data prepared by hand from the Health export of Dec 14, 2026):
- **6 indicators:** weight (current week average and 4-week change), body fat (same), 30-day average daily energy and change against the previous 30, 14-day average sleep against a 7 h goal, 30-day average steps, strength sessions this month against last month. Plus a one-sentence summary.
- **Weekly weight and body fat**, with a line at the weight limit.
- **Daily energy expenditure:** active calories per day (bars) and total expenditure as a 7-day moving average (line). Total = basal + active.
- **Workouts per month and type** (Apple Watch and Hevy), stacked.
- **Steps per day**, 7-day moving average, reference at 10,000.
- **Fitness:** monthly average of VO2max, resting HR, HRV (SDNN) and sleep.
- **Table of the last 14 days:** active, basal, total, steps, exercise minutes, sleep.

## 7. Data map and rules

### Sources
| Source | How it arrives | Frequency |
|---|---|---|
| Apple Health | Health Auto Export POSTs to the API (REST destination) with a token | Daily or more, depending on iOS |
| Apple Health, history | Full export from the Health app (ZIP with XML), imported once | Once |
| Hevy | The API fetches workouts (paginated) the first time; afterwards only changes through the events endpoint (created, edited, deleted) | Scheduled job, e.g. hourly |
| Renpho, extra metrics | CSV exported from the Renpho app and uploaded from the web app | Manual, ~monthly |

### Metrics
| Metric | Source | Unit |
|---|---|---|
| Weight, body fat % | Renpho via Apple Health | kg, % |
| Visceral fat, water %, muscle and bone mass, protein, BMR, metabolic age | Renpho CSV | various |
| Active and basal calories, steps, exercise minutes | Apple Watch via Health | kcal, steps, min |
| Sleep | Apple Watch via Health | h |
| Resting HR, HRV (SDNN), VO2max | Apple Watch via Health | bpm, ms, ml/kg/min |
| Workouts (type, duration) | Apple Watch via Health and Hevy | — |
| Sets, reps, weight per exercise; exercise catalog with muscle group | Hevy | kg, reps |

### Rules (inherited from the manual dashboard; kept unless validation with real data says otherwise)
1. **Weight:** one weigh-in per day, the morning one: the first from 04:00 to 12:00 local time. One made between midnight and 04:00 counts only if that morning has no other. *(Changed 2027-01-01. Before, it was the first before 12:00, so one made after midnight, really of the night before, went ahead of the morning one.)* Weekly averages Monday to Sunday, complete weeks only.
2. **Steps, calories, exercise:** Apple Watch records only, without adding iPhone or Renpho. *To validate:* if Health Auto Export delivers totals already deduplicated by Apple (HealthKit statistics), use those, which match the Health app and recover iPhone steps when the watch is not worn.
3. **Current day:** excluded from averages and daily charts.
4. **Time zone:** every day is cut in local time (America/Mexico_City). The original timestamp is stored in UTC.
5. **Fixed goals:** sleep 7 h, steps 10,000, weight limit (set by the user). They live in configuration, not in frontend code.
6. **Weight limit alert:** fires if the weekly average is above the weight limit and does not come down for 3 to 4 consecutive weeks. The exact number of weeks (3 or 4) is configurable; it starts at 3.
7. **Workouts (confirmed in M1):** Hevy writes every strength workout into Health (source "Hevy", traditional strength type), so it arrives twice: through the Hevy API and through Health. They are merged into one if they overlap in time: sets, weights and exercises from the Hevy API; calories and heart rate from the Health record. Every other Health workout (elliptical, walking, cardio dance, running, stairs, cycling, and strength workouts logged with the Workout app before using Hevy) is a workout of its own and goes in as is.
8. **Always keep the raw data:** everything that arrives is stored as is (original JSON or CSV) before cleaning it. If a rule changes, the full history is recomputed from the raw data.
9. **Renpho without duplicates:** weight, body fat % and lean mass arrive through Apple Health and through the Renpho CSV. Each source keeps its own table, and a day takes the first weigh-in before noon across both, for each metric; at the same instant, Health's. Nothing is added up. The other metrics come only from the CSV. *(Changed 2027-01-01. Before, weight and body fat % always came from Health, so a weigh-in had no weight until Health delivered it.)*
10. **Repeatable imports:** receiving the same data again (a Health Auto Export retry, the same CSV twice, the same Hevy page) does not create duplicates.
11. **Sleep:** the night is assigned to the day you wake up (the night of December 10 to 11 counts for the 11th). Available stages: core, deep, REM and awake.

### Validation with real data (first technical task)
Before designing final tables: get a real Health Auto Export JSON and a real Hevy API response, and answer: format, whether steps arrive deduplicated (rule 2), whether there are duplicate workouts (rule 7), how sleep arrives and in which time zone the dates come. The answers update this section.

**Results, 2026-12-18 (7-day Health Auto Export sample as CSV and a full Hevy export from the web):**
- **Health Auto Export format:** the non-aggregated CSV has one record per second (628,000 rows in 7 days, 120 MB compressed) and the app loses the export if it goes to the background. The automation uses **JSON aggregated by day**, in kcal, which is small. **The history does not come from Health Auto Export:** it comes from the Health app's full export (XML), as already planned for M5.
- **Source of each data point:** the CSV does not include it. To be confirmed with the JSON (rule 2).
- **Sleep:** empty in the per-second CSV. To be confirmed with the aggregated JSON.
- **Time zone:** the CSV has local time in 12-hour format without a time zone. The JSON should include it; if not, America/Mexico_City is assumed (rule 4).
- **Weight:** up to two weigh-ins per day (early morning and night). Rule 1 is confirmed.
- **Energy:** arrives in kJ unless configured; kcal is requested.
- **Workouts:** duplicates confirmed (rule 7).
- **Hevy:** history since April 2026, normal sets only. The CSV has no identifiers or muscle groups, and dates come as Spanish text ("17 dic 2026, 06:21"). The sync uses the API (identifiers, catalog with muscle groups, change events). Workouts before April 2026 only exist in Health.
- **Data minimization:** the export includes categories the app does not use (medications, symptoms, mood, sexual activity). The Health Auto Export automation is configured to send only the metrics in section 7.

**Second round, 2026-12-18 (Health Auto Export aggregated by day and the Health app's full XML export):**
- **Steps (rule 2, resolved):** on a day compared, the Health Auto Export aggregate was slightly above the watch alone, and the iPhone was below both (Apple deduplicates and uses the watch, filling in with the iPhone where the watch has no data). Day-to-day uses the Health Auto Export aggregate; the history from the XML uses the watch only. The difference is under 0.2%.
- **Weight (rule 1):** Health Auto Export's daily aggregate is the **day's average**, not the morning weigh-in. Weight, body fat and lean mass are sent **non-aggregated** (few records: about 2 per day, from "RENPHO Health").
- **Health Auto Export automation setup:** three REST automations in JSON and kcal, because each automation exports a single data type: Health Metrics aggregated by day (steps, active and basal energy, exercise minutes, sleep, resting HR, HRV, VO2max), Health Metrics non-aggregated (weight, body fat %, lean mass) and Workouts (without route data). None sends medications, symptoms, mood, cycle, ECG or sexual activity. *Corrected 2026-12-20: the M1 sample came from a manual export, which can mix types; an automation cannot.*
- **Full Health export (history):** 1 GB XML (plus 415 MB of clinical documents that are not used), with date, time and time zone (`2026-12-11 04:39:03 -0600`) and the source device on every record. It is read as a stream, never fully in memory. The original file is kept outside the database (on Itzli's Mac), not in Postgres.
- **Start date:** the Apple Watch starts on September 3, 2025; that is day 1 of the watch metrics (activity, heart, sleep, workouts). Weigh-ins come from the scale, not the watch, so they start earlier, on August 29, 2025, the first day with the scale (updated 2026-12-21). There is iPhone data since January 2023 (steps, energy, walking), but it is left out of version 1 because it comes from another device and is not comparable.
- **Workouts in the history:** from the watch since September 2025 and from Hevy since April 2026.

**Health Auto Export JSON (confirmed):** every data point carries its source (`"source": "Apple Watch de Usuario|iPhone de Usuario"`) and its time zone (`2026-12-12 12:00:00 am -0600`). Watch out for the 12-hour format: in workouts, a special space (U+202F) comes before "am/pm"; the date parser must accept it and has tests for it. Sleep includes start, end and the night's stages, and is dated by the wake-up day (rule 11 confirmed). Each workout carries its own Health identifier (`id`), used to avoid duplicates when it is received twice (rule 10). By default energy arrives in kJ and the file includes `medications`: both are fixed in the automation's settings.

**M1 closed**, except for the test call to the Hevy API, which happens at the start of M4.

## 8. Architecture

```
iPhone (Health Auto Export) --POST with token--> API (Railway) <--> Postgres (Railway)
Hevy API <--scheduled job-- API (Railway)
React app (Vercel) --HTTPS with session--> API (Railway)
Browser (Renpho CSV) --upload--> API
```

**Decisions**
| Piece | Decision | Why |
|---|---|---|
| Language | TypeScript everywhere | Already mastered; a single language |
| API | NestJS, in a Docker container | It is factorai-core's framework (Nest 10 on Express): what is learned here helps understand the day job's backend. Itzli already knows Express and started with Nest (Theme Factory case, 2025) |
| Data access | TypeORM, with hand-written SQL for period aggregations | Same ORM as factorai-core; report SQL is written explicitly to really learn SQL |
| Validation, scheduled jobs, API docs | class-validator, @nestjs/schedule, Swagger | The same pieces as factorai-core |
| Database | Postgres on Railway | Next to the API; real SQL |
| API and database hosting | Railway, Hobby plan | Always-on server, Docker in production, ~5 to 8 USD/month |
| Frontend | React + Vite on Vercel Hobby | Free; home turf |
| Repositories | Two: `tonalli-api` (Nest, Docker, Postgres and the project docs) and `tonalli-web` (React) | Same as at Factora (factorai-core separate from factorai-app); each repo deploys on its own: Railway points to one and Vercel to the other, with no subfolder configuration |
| Frontend-backend contract | The API publishes its OpenAPI document with Swagger and exports `openapi.json`; the web app copies that file and generates its types (`openapi-typescript`). The copy is updated by hand and the diff is reviewed, never during the build | It is factorai-app's pattern (`pnpm gen:contract`); it replaces a monorepo's shared types package and teaches what an API contract is |
| Visual style | `@codigo-obsidiana/design-tokens` (brand `obsidiana`) and `@codigo-obsidiana/themes`, with Tailwind 4; shadcn preset by default (the daisyUI one also exists) | Tonalli lives on a subdomain of codigo-obsidiana.dev and should look like part of the same family. The packages are on GitHub Packages: `.npmrc` uses `${GITHUB_TOKEN}`, which is already a shared team variable in Vercel (used by codigo-obsidiana and ixiptla) |
| Local development | Docker Compose with Postgres | Same as production; the real database is never touched |
| Scheduled jobs | Inside the API or as a Railway cron service (decided by the plan) | |
| Budget | At most 150 to 200 MXN/month | Spending limit configured on Railway from day 1 |

**Discarded:** pnpm monorepo with `apps/api`, `apps/web` and `packages/shared` (its only advantage here was shared types, which the OpenAPI contract covers; Itzli prefers monorepos only for pieces of the same kind); Hono (lighter and more transparent, but not what is used at work); Vercel + Neon (free, but hides the server we want to learn); AWS (6 months of credits, the database is not free, steep learning curve; kept as a version 2 milestone); local SQLite and Electron (no longer apply with the cloud from the start).

**Security (required from the start)**
- Secrets (Hevy key, Health Auto Export token, database connection, session secret) only in Railway and Vercel environment variables; never in the repo. `.env.example` without values.
- Health Auto Export endpoint protected by its own token.
- App protected by single-user login; session in a secure cookie. A maintained authentication library is used, no hand-written cryptography.
- CORS: the API only accepts the frontend's domain.
- Postgres backups configured and tested (restore at least once).
- Test data is always made up; no real health data in code, tests or fixtures.

**Ready for the future without building it:** tables carry `user_id` even though there is a single user, so the multi-user door stays open. The only user is created with a command; there is no public sign-up.

**Language:** everything in the repositories is in English: docs, code, tables, variable names, comments and API messages. Only the app's user-facing text is in Spanish (Mexico). (Changed on 2026-12-19; it used to say interface and docs in Spanish.)

**Phone first:** every view must work well on the iPhone screen; that is where it will be used most.

**Stages:** the start and end dates of each stage (for example, when a deficit started and when it moved to maintenance) are entered by Itzli in the app.

## 9. Technical way of working

- Two repositories: `tonalli-api` and `tonalli-web`, each with pnpm, its own CI and its own deployment. The project docs (design, roadmap, plans and `docs/learnings/`) live in `tonalli-api`, because the backend is the learning focus; the `tonalli-web` README links to them.
- When a change touches both sides: first the API PR (with its updated `openapi.json`), then the web PR, which copies the contract and regenerates its types.
- Database migrations versioned in `tonalli-api`.
- API tests with Jest (the Nest standard and factorai-core's); the rules in section 7 have tests with made-up data. Integration tests against Postgres in Docker. Frontend with Vitest.
- CI on GitHub Actions in each repo: types, tests and lint on every push.
- Repos ready to be public from day 1 (README, license, no secrets); they are made public when Itzli decides.

## 10. Build order (detail in the plan)

Detail and estimate per milestone in `docs/roadmap.md`.

1. Validation with real data (section 7).
2. End-to-end skeleton: both repos, API on Railway with Postgres, CI, frontend on Vercel showing the API status. First real deployment.
3. Security before data: login, Health Auto Export token, tested backups. No real data reaches the cloud before this.
4. Hevy: full and change-based sync.
5. Apple Health: Health Auto Export endpoint + history import.
6. Rules and calculations in the API; views that replicate the manual dashboard.
7. Interactivity: periods, comparison, stages, exercise detail, volume per muscle.
8. Renpho CSV, source status, weight limit alert.

## 11. Decisions left for the plan or the builder

**Resolved on 2026-12-18** in the tech spec and the ADRs (see "Changes after approval"). Kept as a record.

- API domain and login on the iPhone (any browser: they all use WebKit and block cross-site cookies): Railway's Free plan does not give container services a custom domain (the 30-day trial and Hobby do). The tech spec decides between moving to Hobby at the start of M3 (`api.tonalli.codigo-obsidiana.dev`) or having Vercel forward API calls from the app's domain.
- Authentication library (by default, factorai-core's combination: Passport + JWT, in a secure cookie) and charting library.
- Whether the scheduled Hevy job lives inside the API (@nestjs/schedule) or as a separate Railway cron service.
- Visual design of the new views: the visual style (color, typography, spacing) comes from the Código Obsidiana tokens; the layout of each view starts from the manual dashboard.
- Posts: made-up numbers or decided per post; no personal medical data (decided 2026-12-18).
