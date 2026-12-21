# M6a: the daily table, Inicio and Actividad. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `daily_summary` rebuilt from the clean tables, checked against the manual dashboard, and the Inicio and Actividad screens live on the iPhone with real data, each one API plus web.

**Architecture:** Three slices (design, "Approaches"): **foundation** (settings, `daily_summary`, `rebuildDays`, comparison script), **Inicio** (`GET /home` + screen), **Actividad** (`GET /activity` + screen + navigation). The API computes everything with hand-written SQL over `daily_summary` and pure functions in a `RulesModule`; the web only draws. In each slice the API PR merges and deploys before the web PR that calls it.

**Tech Stack:** API: NestJS 11, TypeORM 0.3 (hand-written migrations, plain SQL), Postgres 18, Jest + supertest. Web (`tonalli-web`): React 19, Vite 8, Tailwind 4 with the Horizonte tokens, React Router 7 (library mode, new), visx (new), native `fetch` with types generated from the committed `openapi.json`, Vitest.

**Spec:** `docs/specs/2026-12-20-m6a-design.md` (approved 2026-12-20), which builds on the tech spec (sections 8.1, 8.6, 10, 11.2, 11.3, 12) and the design (sections 6 and 7). Screens: canvas `53b2f9f5-0a44-4a8e-b139-f0acbfcbe6be`, files `project/MkInicioClaro.dc.html`, `project/MkInicioOscuro.dc.html`, `project/DkInicio.dc.html`, `project/WfActividad.dc.html`, `project/DkActividad.dc.html`; tokens in `docs/specs/2026-12-18-tonalli-visual-research.md`, section 9c.

> **Changed 2026-12-21:** the approved design of Inicio and Actividad is Horizonte 2 (`docs/specs/2026-12-21-horizonte-2-design.md`). It replaces the mockup files named above and visx (proven in Task 10, Step 1). The 9c color tokens stay.

## Global Constraints

- Each task is one small PR: one concept, under ~200 hand-written lines. The description explains what, why, the discarded alternative and new concepts with links, and has 2 or 3 comprehension questions. TDD (show the test failing) and one mutation check per rule. Itzli approves and merges; Claude never merges.
- Everything in the repositories is in English except user-facing text in `tonalli-web` (es-MX). No `Co-Authored-By` or attribution lines. Conventional Commits.
- **No real health data, and no real weight limit, in repos, PRs, tests, fixtures or logs.** Fixtures use made-up numbers. The comparison script's output stays in the terminal.
- Days in `America/Mexico_City` (`toLocalDay`); "yesterday" means yesterday there. The current day is never written to `daily_summary` nor shown in averages (rule 3).
- **Null means no data; 0 is a value.** Averages divide by days that have data, never by calendar days.
- **Activity cutover:** applied on write by `HealthRepository` (Task 1b): the XML owns days `<= 2026-12-17`, Health Auto Export days `>= 2026-12-18`, and the other source only fills gaps. The rebuild reads one row per day and metric and never looks at `origin`. Constant `HEALTH_CUTOVER = '2026-12-18'` in `src/health-data/cutover.ts`.
- Strength session: an effective Hevy workout, or an `apple_health` workout with `activity_type = 'strength'` and `source_name <> 'Hevy'` on a day without an effective Hevy workout (tech spec 10; changed 2026-12-21, it was "before `2026-04-18`").
- Series use tech spec 11.2: `{ range: { from, to }, points: [{ date, value | null, lowConfidence? }], gaps: [{ from, to, kind, label }] }`; `label` in Spanish.
- Errors `{ error: CODE, message }`. New code: none expected; `PUT /settings` validation failures use the existing `INVALID_PAYLOAD` 422 handling pattern of the settings module.
- Web: follow the mockups' values (9c tokens, radii, type, spacing); text 24 px from the screen edge, cards 16 px; 44 px touch targets; both themes; every chart has loading (same-height skeleton), no-data and error-with-retry states; `h1` per screen, heading per card, chart text >= 12 px.
- After each API merge: Railway `list-deployments` SUCCESS and `curl /health`. Before the first production migration of this plan: `pnpm backup:prod`.
- Web contract: after an API PR merges, `cp ../tonalli-api/openapi.json contract/ && pnpm gen:contract` in the web PR.

## Review Focus

1. **A user with no data yet** (fresh local database): `GET /home` and `GET /activity` answer 200 with `null` values and empty series, and the screens show their no-data state, never a crash or `NaN`.
2. **No weight limit set:** `marginToLimitKg` is `null`; Inicio hides the limit line and the margin and links to Ajustes.
3. **Days that overlap the cutover:** a day before 2026-12-18 that arrives from both sources keeps the XML value; a day after keeps Health Auto Export's, in any order of arrival (Task 1b).
4. **Gaps:** a week without weigh-ins or days without watch data come out as `null` points plus a named gap, and the 7-day average is `null` with fewer than 4 days of data.
5. **Midnight in Mexico City vs UTC:** a request at 23:30 Mexico City (05:30 UTC next day) still treats "yesterday" in Mexico City as the last day.

Each line has its test in the task that owns the code (Tasks 2, 3, 5, 6, 9).

---

## Slice 0: foundation

### Task 1: `user_settings` and `GET`/`PUT /settings`

**Files:**
- Create: `src/database/migrations/<ts>-create-user-settings.ts`, `src/settings/user-settings.repository.ts`, `test/settings.e2e-spec.ts`
- Modify: `src/settings/settings.controller.ts`, `src/settings/settings.dto.ts`, `src/settings/settings.module.ts`, `openapi.json`

**Interfaces:**
- Produces: table `user_settings (user_id uuid PK → users ON DELETE CASCADE, sleep_goal_min int NOT NULL DEFAULT 420 CHECK > 0, steps_goal int NOT NULL DEFAULT 10000 CHECK > 0, weight_limit_kg numeric(5,2) NULL CHECK > 0, theme text NOT NULL DEFAULT 'system' CHECK IN ('system','light','dark'), updated_at timestamptz)`. `UserSettingsRepository.get(userId): Promise<UserSettings>` (defaults when there is no row), `.update(userId, patch: Partial<UserSettings>): Promise<UserSettings>`. `UserSettings { sleepGoalMin: number; stepsGoal: number; weightLimitKg: number | null; theme: 'system'|'light'|'dark' }`. Routes `GET /settings` → `UserSettings`; `PUT /settings` with a partial body → `UserSettings`.

- [x] **Step 1: Failing e2e tests:** no session → 401; `GET` with no row → defaults `{ sleepGoalMin: 420, stepsGoal: 10000, weightLimitKg: null, theme: 'system' }`; `PUT { weightLimitKg: 80.5 }` then `GET` → limit 80.5, other fields unchanged; `PUT { weightLimitKg: null }` clears it; `PUT { stepsGoal: 0 }` → 422 `INVALID_PAYLOAD`; `PUT` from another `Origin` → 403 `FORBIDDEN_ORIGIN`; the Hevy routes still pass.
- [x] **Step 2:** watch them fail.
- [x] **Step 3:** migration, repository (upsert by `user_id`), routes. Validate the body by hand in the DTO mapper like the existing settings code (numbers, ranges, theme enum).
- [x] **Step 4:** tests pass; migration revert + run; `pnpm openapi:export`; full checks.
- [x] **Step 5: Commit and PR** `feat: add user settings for goals and weight limit`.

### Task 1b: the cutover decides on write (added 2026-12-21)

The plan assumed a day could hold both origins; the tables keep one row, and Health Auto Export always won. Its 7-day resend had replaced the history of 2026-12-13 to 12-17 and duplicated 13 workouts.

- [x] `HealthRepository` picks the owner by day; `HealthIngestService` leaves out Health Auto Export workouts from before the cutover; a data migration restores the days from `raw_payloads` and deletes the duplicated workouts.
- [x] After the merge (checked 2026-12-21): in production, no `hae_aggregate` row before 2026-12-18 except `resting_hr`, and no duplicated workouts.
- [x] **Follow-up, own PR:** the history script dropped every resting heart rate record and most VO2max ones, because the export leaves `device` out of them. It accepts them now.
- [x] History imported again in production 2026-12-21: 16 months stored, `resting_hr` 470 days, `vo2max` 168.

### Task 2: `daily_summary` and `rebuildDays` for body and activity

**Files:**
- Create: `src/database/migrations/<ts>-create-daily-summary.ts`, `src/daily/daily.module.ts`, `src/daily/daily.repository.ts`, `src/daily/yesterday.ts`, `src/daily/yesterday.spec.ts`, `test/daily-rebuild.e2e-spec.ts`

**Interfaces:**
- Consumes: `daily_metric_values`, `body_measurements` (M5).
- Produces: table `daily_summary` exactly as tech spec 8.6 **without** `stage_id`. `yesterdayInMexicoCity(now: Date): string` (YYYY-MM-DD). `DailyRepository.rebuildDays(userId: string, from: string, to: string): Promise<number>` (days written); `to` is clamped to yesterday.

- [x] **Step 1: Failing tests:** `yesterdayInMexicoCity(new Date('2026-12-21T05:30:00Z'))` → `'2026-12-19'` (Review Focus 5). E2e with made-up rows: two weigh-ins on one day at 07:10 and 09:00 local plus one at 13:00 → `weight_kg` is the 07:10 one (rule 1); a day with only a 13:00 weigh-in → `weight_kg` null; `total_kcal` = active + basal, null if either is missing; a day with no activity rows → `steps` null and `has_watch_data` false; rebuilding the same range twice gives the same rows; `to` = today is clamped and today has no row.
- [x] **Step 2:** watch them fail.
- [x] **Step 3:** one transaction: `DELETE` the range, `INSERT … SELECT` from `generate_series(from, to)` left-joined to one subquery per block. Weight: `DISTINCT ON (local_day) … WHERE (measured_at AT TIME ZONE 'America/Mexico_City')::time < '12:00' ORDER BY local_day, measured_at`. Activity: pivot `daily_metric_values`.
- [x] **Step 4:** mutation checks (use `<=` 12:00), tests pass, full checks, migration revert + run.
- [x] **Step 5: Commit and PR** `feat: rebuild the daily table for body and activity`.

*Built with two additions: `has_watch_data` looks for a heart metric, because steps and energy can come from the iPhone; and a lock per user, because Health Auto Export sends its three automations at almost the same time.*

### Task 3: sleep, fitness and workouts in the rebuild; who calls it

**Files:**
- Create: `src/cli/rebuild-daily.ts`
- Modify: `src/daily/daily.repository.ts`, `src/health-data/health-ingest.service.ts`, `src/hevy/hevy-sync.service.ts`, `package.json` (`daily:rebuild`, `daily:rebuild:prod`), `test/daily-rebuild.e2e-spec.ts`, ingestion and sync e2e tests

**Interfaces:**
- Consumes: Task 2; `sleep_nights`, `effective_workouts`.
- Produces: `rebuildDays` also fills `sleep_min` (`asleep_min` of the night whose `wake_day` is the day), `resting_hr`, `hrv_sdnn`, `vo2max`, `workouts`, `strength_sessions`. `DailyRepository.rebuildAll(userId): Promise<number>` (first day with any data → yesterday). CLI `pnpm daily:rebuild --all` (local, ts-node) and `npm run daily:rebuild:prod -- --all` (compiled, via `railway ssh`).

- [x] **Step 1: Failing tests:** a day with no workouts → `workouts` 0, `strength_sessions` 0 (0 is a value); a merged Health copy of a Hevy workout counts once; a watch strength workout on 2026-04-17 counts as a strength session and one on 2026-04-18 does not; a day without a night → `sleep_min` null; ingesting a Health Auto Export fixture rebuilds the days it touched (rows appear in `daily_summary`); a Hevy sync rebuilds the days of the workouts it upserted or deleted.
- [x] **Step 2:** watch them fail.
- [x] **Step 3:** extend the `INSERT … SELECT`; `HealthIngestService` and `HevySyncService` collect the touched days (min and max of the rows' days) and call `rebuildDays` after their transaction. A rebuild failure is logged and does not fail the ingestion (raw and clean data are already stored; `daily:rebuild` recovers).
- [x] **Step 4:** mutation check (drop the 2026-04-18 cutoff), full checks, `node dist/cli/rebuild-daily.js --all` against a local database.
- [x] **Step 5: Commit and PR** `feat: rebuild sleep, fitness and workouts and call it after ingestion`.
- [x] **Step 6 (after merge, Itzli OKs):** `pnpm backup:prod`, then `railway ssh` + `npm run daily:rebuild:prod -- --all`; check the row count is about one per day since 2025-09-03. *Done 2026-12-21: 474 rows, one per day.*

*Changed while building it: the 2026-04-18 cutoff in Steps 1 and 4 is gone (tonalli-api#48): a watch strength workout counts on any day without Hevy. And an ingestion or sync rebuilds the whole table instead of the touched days. Tracking days had two holes: a workout moved to another date leaves its old day wrong, and a workout synced on its own day is never written, because that day is still the current one and Hevy does not send it again. The hourly sync also completes the table when yesterday is missing.*

### Task 4: comparison with the manual dashboard

**Files:**
- Create: `scripts/compare-dashboard.ts`, `docs/runbooks/compare-dashboard.md`
- Modify: `package.json` (`dashboard:compare`)

**Interfaces:**
- Consumes: `daily_summary` (Task 3).
- Produces: `pnpm dashboard:compare --from 2025-09-03 --until 2026-12-14 --csv-dir <local folder>`: reads the dashboard's daily CSVs (outside the repo, never committed) and prints, per metric (`steps`, `active_kcal`, `basal_kcal`, `exercise_min`, `sleep_min`, `weight_kg`), how many days match exactly, how many differ, the largest difference % and the worst 5 days by date (no values). `compareDays(ours: Map<string, number|null>, theirs: Map<string, number|null>): { equal: number; differ: number; missingOurs: number; missingTheirs: number; worst: { day: string; diffPct: number }[] }`. The six indicators are compared in Task 11 with `HomeService.indicators` (Task 6).

- [x] **Step 1: Failing test for `compareDays`:** equal values count as `equal`; 100 vs 101 → `diffPct` 1.0; a day null on our side and present on theirs → `missingOurs`; `worst` sorted by `diffPct` descending, at most 5.
- [x] **Step 2:** watch it fail, implement, pass.
- [x] **Step 3:** the CLI reads `DATABASE_URL` (local database with a full `daily:rebuild` by default) and prints to the terminal only.
- [x] **Step 4:** runbook `docs/runbooks/compare-dashboard.md` with the exact commands and the CSV column names it expects (names only).
- [x] **Step 5: Commit and PR** `feat: compare the daily table with the manual dashboard`. Itzli runs it; a metric with differences gets a fix or a written reason (for example the steps cutover) before Slice 1 starts.

*Result (2026-12-21): steps, energy and exercise match on all 466 days; sleep, weight and the monthly markers differ only for reasons written in the runbook. No fix needed. Weight is compared by week and the markers by month, because that is how the dashboard keeps them.*

---

## Slice 1: Inicio

### Task 5: pure rules for Inicio

**Files:**
- Create: `src/rules/weekly.ts`, `src/rules/weekly.spec.ts`, `src/rules/moving-average.ts`, `src/rules/moving-average.spec.ts`, `src/rules/summary-sentence.ts`, `src/rules/summary-sentence.spec.ts`

**Interfaces:**
- Produces:
  - `weeklyAverages(days: { day: string; value: number | null }[], lastDay: string): { weekStart: string; value: number | null; count: number; lowConfidence: boolean; complete: boolean }[]` (Monday to Sunday; `lowConfidence` when `count < 3`; `complete` false for the week that contains `lastDay` unless `lastDay` is a Sunday).
  - `usualRange(weeks: { value: number | null; complete: boolean }[]): { low: number; high: number } | null` (min and max of the complete weeks' values; null with fewer than 2).
  - `movingAverage7(days: { day: string; value: number | null }[]): { day: string; value: number | null }[]` (null with fewer than 4 values in the 7-day window ending that day).
  - `summarySentence(input: { weightDeltaKg4w: number | null; shortSleepNights7: number | null; sleepGoalMin: number; strengthThisMonth: number | null }): string` (fixed es-MX templates; reviewed by Itzli in the PR).

- [x] **Step 1: Failing tests:** a week with 2 weigh-ins → `lowConfidence: true`; a week with none → `value: null` (Review Focus 4); the current partial week is `complete: false`; `movingAverage7` with 3 values in the window → null, with 4 → their average; `summarySentence({ weightDeltaKg4w: -0.4, shortSleepNights7: 4, strengthThisMonth: null })` → `'Bajaste 0.4 kg en cuatro semanas. Dormiste menos de 7 horas cuatro de las últimas siete noches.'`; all nulls → a neutral sentence, never "null" or "NaN".
- [x] **Step 2:** watch them fail; **Step 3:** implement; **Step 4:** mutation checks; full checks.
- [x] **Step 5: Commit and PR** `feat: add weekly, moving average and summary rules`.

*Changed while building it: no `rules.module.ts`, because pure functions are imported and need no Nest module; and `summarySentence` receives the sleep goal, which the user can change in Ajustes.*

### Task 6: `GET /home`

**Files:**
- Create: `src/reports/reports.module.ts`, `src/reports/home.service.ts`, `src/reports/home.controller.ts`, `src/reports/home.dto.ts`, `src/reports/series.dto.ts`, `test/home.e2e-spec.ts`
- Modify: `src/app.module.ts`, `openapi.json`

**Interfaces:**
- Consumes: Tasks 1, 3, 5; `source_status`.
- Produces: `GET /home` → `HomeDto` as tech spec 11.3 plus `weightSeries: SeriesDto` (12 complete weeks), `usualRange: { low, high } | null`, `weightLimitKg: number | null`. `HomeService.indicators(userId, asOf: string)`. `SeriesDto`, `GapDto`, `ComparisonDto` reused by Task 9. Indicator windows: weight = the current week's average up to yesterday if it has weigh-ins, else the latest week with weigh-ins (`stale: true` when that week ended more than 7 days ago), compared with the week 4 weeks earlier; body fat the same; energy = 30-day average of `total_kcal` vs the previous 30; sleep = 14-day average of `sleep_min` with `goal`; steps = 30-day average with `goal`; strength = this calendar month up to yesterday vs all of last month. `staleSources`: `health` with `last_data_at` older than 36 h, `hevy` when its last sync failed or it has not run for 24 h (tech spec 8.5; corrected 2026-12-21, it said 48 h without Hevy data, which a rest of two days would trigger), each `{ source, lastDataAt }`.

- [x] **Step 1: Failing e2e tests:** fresh user with no data → 200, every indicator `value: null`, `comparison.status: 'no_data_to_compare'`, `weightSeries.points` all null (Review Focus 1); no limit → `marginToLimitKg: null` (Review Focus 2); limit 80 and weekly average 78.3 → `marginToLimitKg: 1.7`; a week without weigh-ins inside the 12 → a `no_weigh_ins` gap labeled `'Sin pesajes, 1 semana'`; `health.last_data_at` 40 h ago → in `staleSources`; the current day's data never counts.
- [x] **Step 2:** watch them fail; **Step 3:** implement with SQL over `daily_summary` and the Task 5 rules; **Step 4:** full checks, `pnpm openapi:export`, `node dist/main` + `curl` with a session cookie.
- [x] **Step 5: Commit and PR** `feat: serve the home indicators`. Deploy check after merge.

### Task 7 (tonalli-web): router, Ajustes goals and weight limit

**Files:**
- Create: `src/routes.tsx`, `src/screens/AjustesScreen.tsx`, `src/components/GoalsSettings.tsx`, `src/components/GoalsSettings.test.tsx`, `src/api/user-settings.ts`
- Modify: `src/App.tsx`, `src/main.tsx`, `contract/openapi.json`, `src/api/contract.d.ts`, `package.json` (`react-router`)

**Interfaces:**
- Consumes: `GET`/`PUT /settings` (Task 1).
- Produces: routes `/` (Inicio, placeholder until Task 8) and `/ajustes` (the current Ajustes content plus `GoalsSettings`); a layout component `AppShell` with the header, used by every screen.

- [x] **Step 1: Failing tests:** `GoalsSettings` loads the values; saving the limit sends `PUT /settings { weightLimitKg: 80.5 }`; an empty limit sends `null`; a 422 shows the Spanish error mapped from `INVALID_PAYLOAD`; inputs are 44 px and labeled.
- [x] **Step 2:** watch them fail; **Step 3:** implement from `WfAjustes`/`DkAjustes` in 9c tokens; **Step 4:** checks, build, local run against the local API.
- [x] **Step 5: Commit and PR** `feat: add routing and goal settings`.

### Task 8 (tonalli-web): Inicio

**Files:**
- Create: `src/screens/InicioScreen.tsx`, `src/charts/HorizonBand.tsx`, `src/charts/WeeklyWeightChart.tsx`, `src/components/IndicatorCard.tsx`, `src/components/StaleSourceBanner.tsx`, tests next to each, `src/api/home.ts`
- Modify: `src/routes.tsx`, `contract/openapi.json`, `src/api/contract.d.ts`, `package.json` (`@visx/scale`, `@visx/shape`, `@visx/group`, `@visx/gradient`)

**Interfaces:**
- Consumes: `GET /home` (Task 6), `AppShell` (Task 7).

- [x] **Step 1: Failing tests:** with a made-up `HomeDto`: the headline shows `69.8 kg` and its sentence; null limit → no limit line, a link to `/ajustes`; a stale source shows the banner text `'Salud no manda datos desde …'`; null indicator → `'Sin datos'`, never `NaN`; the sleep meter above 100% keeps the goal mark; loading, no data and error-with-retry states render.
- [x] **Step 2:** watch them fail; **Step 3:** implement matching `MkInicioClaro`/`MkInicioOscuro`/`DkInicio` (sizes, radii, colors from 9c); **Step 4:** checks, build, visual check in the browser pane at 390 px and desktop, both themes, against the mockups.
- [x] **Step 5: Commit and PR** `feat: add the inicio screen`. After merge, Itzli sets his limit in Ajustes in production and checks Inicio on the iPhone.

*Changed while building it: two PRs, `feat: show the home summary and indicators` and `feat: draw the horizon and the weekly weight chart`. The approved desktop colors are in `MkEscClaro` and `MkEscOscuro`; `DkInicio` is only the wireframe. Horizonte 2 (Task 10) later replaced the weight card, the indicator cards, the banner and visx; its meters have no goal mark. No PR records the check on the iPhone, so it is now Task 11, Step 3.*

---

## Slice 2: Actividad

### Task 9: `GET /activity`

**Files:**
- Create: `src/reports/activity.service.ts`, `src/reports/activity.controller.ts`, `src/reports/activity.dto.ts`, `test/activity.e2e-spec.ts`
- Modify: `src/reports/reports.module.ts`, `openapi.json`

**Interfaces:**
- Consumes: Tasks 3, 5, 6 (`SeriesDto`).
- Produces: `GET /activity` → `{ asOf, activeKcal: SeriesDto (90 days), totalKcalAvg7: SeriesDto, steps: SeriesDto, stepsAvg7: SeriesDto, stepsGoal: number, fitnessMonthly: { month: string; vo2max: number | null; restingHr: number | null; hrvSdnn: number | null; sleepMin: number | null }[] (12 months), last14: { day, activeKcal, basalKcal, totalKcal, steps, exerciseMin, sleepMin }[] }`.

- [x] **Step 1: Failing e2e tests:** fresh user → 200 with null points and empty `last14` values as null; 3 days of data in a window → `totalKcalAvg7` null there, 4 → a number (Review Focus 4); a run of days without watch data → a `no_watch_data` gap; `last14` ends yesterday and has 14 rows even with gaps.
- [x] **Step 2:** watch them fail; **Step 3:** implement; **Step 4:** full checks, `pnpm openapi:export`.
- [x] **Step 5: Commit and PR** `feat: serve the activity report`.

*Changed while building it: the answer also has `sleep` (90 nights) and `sleepGoalMin`, because the PRD asks for sleep against the goal and the wireframe draws it. Task 10 added `sleepAvg7`, the weekly bars and the goal counts. The moving averages carry no named gaps: a null there means fewer than 4 days with data, not a day without the watch.*

### Task 10 (tonalli-web): Actividad and the navigation

**Files:**
- Create: `src/screens/ActividadScreen.tsx`, `src/charts/DailyBarsWithAverage.tsx`, `src/charts/MonthlyFitness.tsx`, `src/components/Last14Table.tsx`, `src/components/BottomNav.tsx`, tests next to each, `src/api/activity.ts`
- Modify: `src/routes.tsx`, `src/components/AppShell.tsx`, `contract/openapi.json`, `src/api/contract.d.ts`

**Interfaces:**
- Consumes: `GET /activity` (Task 9).

*Added after the mockup was approved: `GET /activity` also has `sleepAvg7`, a 90-day series like `stepsAvg7`. The sleep headline shows its latest value, so the 7-day rule stays in the API.*

- [x] **Step 0 (before code):** a colored mockup of Actividad (mobile, both themes) built from `WfActividad` and `DkActividad` with 9c tokens, shown to Itzli; code starts after his OK.

*Changed 2026-12-21: the design is now Horizonte 2 (`docs/specs/2026-12-21-horizonte-2-design.md`). It replaces the mockup of Step 0 and changes Inicio (Task 8) too, so this task is now several PRs. The file list above is the original one; the spec says which component replaces what.*

**Branches:** partial PRs go to `feat/horizonte-2`, one branch with that name in each repo. At the end, one PR per repo goes to `main`, so production builds once. If both repos change, the API merges first.

**Every screen PR** carries the four pairs of screenshots and the table of differences (spec, section 8). Tests come first, as in every task.

Done:

- [x] **Navigation:** bottom bar and sidebar, tonalli-web#15.
- [x] **`sleepAvg7`** in `GET /activity`, tonalli-api#52.

Horizonte 2, in this order:

- [x] **Step 1: the horizon in shadcn `Chart`**, tonalli-web#16. The three proofs passed: hatched gaps, margin text and left-to-right draw (spec, section 6).
- [x] **Step 2: Inicio**, tonalli-web#17. Indicator rows, edge cases and states; the weight card and visx are gone. tonalli-web#19 replays the motion on a page reload.
- [x] **Step 3: navigation with shadcn `Sidebar`**, tonalli-web#18. The bottom bar stays custom, with `Button` `ghost`. Sections that do not exist yet are dimmed, without "Próximamente", and are not links.
- [x] **Step 3b: weekly bars and counts**, tonalli-api#55, in `GET /activity` (spec, section 11, points 2 and 3): `activeKcalBars`, `stepsBars`, `sleepBars`, `stepsGoalDays` and `sleepGoalNights`. A week with fewer than 4 days with data is null.
- [x] **Step 4: Actividad, daily charts**, tonalli-web#20. A null point breaks the line, and the labels are no longer over the bars (spec, section 9).
- [x] **Step 5: Actividad, fitness, table and link**, tonalli-web#21. The table is no longer cut on mobile, null cells say "Sin datos", the Actividad link is on, and a screen that breaks shows an error in Spanish.

The open points these steps needed are decided (spec, section 11).

### Task 11: close M6a

**Files:**
- Modify: `docs/plans/2026-12-20-m6a-daily-table-inicio-actividad.md` (ticks), `docs/specs/2026-12-18-tonalli-tech-spec.md` (8.6 without `stage_id` until M7, section 12 native `fetch`, change history), `docs/roadmap.md`
- Create: `docs/learnings/<date>-m6a-daily-table.md` (draft for Itzli to correct)
- Modify: `scripts/compare-dashboard.ts` (indicators mode)

- [x] **Step 1:** add `--indicators --as-of 2026-12-13 --expected <local json>` to `scripts/compare-dashboard.ts`, calling `HomeService.indicators`; Itzli runs it; every indicator within 1% or with a written reason in the PR (percentages only, no values).

  *Done 2026-12-21, mode added in tonalli-api#58. As of 2026-12-13, 6 of 6 are within 1%. This step said 2026-12-14, but the dashboard of that day had data up to the 13th, and `--as-of` is the last day included. As of 2026-12-20, 5 of 6 are; sleep is 1.79% off, with its reason in the [runbook](../runbooks/compare-dashboard.md).*
- [x] **Step 2:** docs as above, and the result in the runbook; **PR** `docs: close m6a`.
- [x] **Step 3 (Itzli):** Inicio and Actividad on the iPhone with real data, in both themes (design, "Done means"). The web PRs say they were not tested on a real iPhone.

  *Done 2026-12-21: Itzli checked the app on his iPhone and it looked right.*

**M6a closed 2026-12-21.** Next: M6b, Cuerpo and Entrenos (`docs/plans/2026-12-21-m6b-cuerpo-entrenos.md`).
