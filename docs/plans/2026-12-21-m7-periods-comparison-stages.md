# M7: periods, comparison and stages. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status:** the design is approved (2026-12-21). The boxes say what is built. **[B1] to [B6]** were the boards of Task 0 that blocked some tasks. Itzli approved all of them on 2026-12-21, and their decisions are in design 7.5. **M7 closed on 2026-12-21:** every box of Task 32 is ticked.

**Goal:** choose the period of Cuerpo, Actividad and Entrenos, see what changed against the period before, and compare two stages.

**Architecture:** The API turns the query into ranges in one place (`src/rules/period.ts`) and compares in another (`src/rules/comparison.ts`). The screens and `GET /report` use the same functions, so they say the same figures. The web keeps the period in the address and only draws.

**Tech Stack:** as M6b: NestJS 11, TypeORM 0.3 with plain SQL, Postgres 18, Jest; React 19, Tailwind 4, shadcn with the Obsidiana preset, shadcn `Chart` (Recharts 3.8), React Router 7, native `fetch`, Vitest. New: the `btree_gist` extension, and Playwright, only local.

**Spec:** `docs/specs/2026-12-21-m7-design.md`. "Design 6.2" below is a section of it. Its tables of dates, rules and texts are not copied here: read the section each task names.

## Global Constraints

- **Branches:** partial PRs go to `feat/m7`, one branch with that name in each repo, created from a fresh `main`. At the end, one PR per repo goes to `main`, **API first**. Only `main` deploys. Itzli approves and merges; Claude never merges.
- **The web in production must keep working with the new API.** Without parameters, every route that exists answers today's values plus new fields. The only exception is `muscles` (design 8, P11). No task changes what an existing test of a route without parameters expects, except that one.
- Each task is one small PR: one concept, about 200 hand-written lines. If a task passes that by much, split it. The description says what, why and the discarded alternative, and has 2 or 3 comprehension questions.
- TDD: show the test failing first, and make one mutation check per rule (break the rule on purpose and see a test fail).
- Everything in the repos is in English except user-facing text (es-MX). Conventional Commits. No `Co-Authored-By` or attribution lines.
- **Public repos:** no real health values or counts, weight limit, medication, device names, exercise history or names of real stages in code, tests, fixtures, screenshots or PRs. Made-up data only.
- **The approved images are a guide, never a source of data.** They do not enter the repos.
- `null` means no data and 0 is a value. The web never computes an average, a sum, a change or a number of weeks.
- Days in `America/Mexico_City`. `asOf` is yesterday; only the list of sessions and Ejercicio include today.
- **One migration:** the `stages` table (Task 8). If another task seems to need one, stop and ask.
- shadcn components with their default classes, added with the CLI; only tokens for color; text at 24 px and cards at 16 px from the edge; 44 px touch targets; chart text of 12 px or more; one `h1` per screen; cards in a row have the same height. The change has no red, green or arrow.
- **Every screen PR** shows the reference next to the built screen, at 390 and 1280 px, light and dark, with made-up data, and a table of differences, each one decided or pending. The PR has the built screenshots; the pairs with the reference are shown to Itzli outside the repo. **The same images are copied to the private `posts/` folder** of the project notes, never to a repo.
- **No code for a screen or state without an approved reference** (Task 0).
- `openapi.json` is generated: after joining another branch run `pnpm openapi:export` again, never merge it by hand. The same for `contract/` in the web, with `pnpm gen:contract`.
- Checks. API: `pnpm typecheck && pnpm lint && pnpm build && pnpm openapi:export && pnpm test`. Web: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Remove the Docker containers and volumes when done.
- **Every task is done when** its tests are green, its mutation check failed as expected, all the checks of its repo pass, and its PR is open against `feat/m7`. "Done when" in a task adds to this.

## Review Focus

1. **Tapping two periods quickly:** the answer of the first one can arrive last. The screen shows the last one chosen (Tasks 17, 20, 22, 23, 26).
2. **"Sincronizar ahora" with 30 d chosen:** the reload asks for 30 d again, not for the default (Task 22).
3. **Two taps on "Guardar":** one stage, and not a second request that says it overlaps with itself (Task 24).
4. **A stage name of 60 characters without spaces:** it does not widen a card, a dialog or the page at 320 px (Tasks 19, 24, 27).
5. **A stage that starts in the future:** it can be saved, it is not the default of "Ahora", and it never breaks the bands of Cuerpo (Tasks 10, 19, 27).

## Order

| Group | Tasks | Can start | Boards |
|---|---|---|---|
| Before any code | 0 | Now | — |
| API: rules and screens | 1 to 7 | After the branches of Task 0 | No |
| API: stages and report | 8 to 12 | 8 at once; the rest in order | No |
| Web: base | 13 to 16 | 13 and 16 at once; 14 after Task 12 | No |
| Web: Cuerpo | 17 to 19 | After 13 to 16 | No |
| Web: Actividad, Entrenos, Ejercicio | 20 to 23 | After 17 | B1, B2, B3, B5: approved 2026-12-21 |
| Web: stages and report | 24 to 28 | 24 after 14; 26 after 17; 28 after 17, 20 to 22 and 26 | B4, B5, B6: approved 2026-12-21 |
| Dates of your choice | 29, 30 | After everything above | No |
| Close | 31, 32 | Last | — |

**At the same time, without touching the same hand-written files:**

- Task 1, Task 3, Task 8, Task 13 and Task 16. Only 1 and 8 meet, in the list of codes of `api-error.ts`: one line each.
- Task 2 follows 1, and Task 4 follows 2, because it creates the shared DTO. Then 5 (also after 3), 6 and 7 at once: three different services.
- Task 9 follows 8, and Task 10 follows 4 and 8. Task 11 follows 4 to 6, and 12 follows 10 and 11.
- After Task 14: Task 15 and Task 24.
- After Task 17: 18 then 19 (same chart); 20 then 21 (same screen); 22; 23; and 26 then 27. Those five lines are independent of each other, and of 24 then 25.

Two API tasks at once always meet in `openapi.json`, and sometimes in `reports.module.ts` (one line).

---

## Task 0 (before any code): boards, branches and one check in production

- [x] **Step 1 (Itzli):** merge the PR with the design and this plan. Then create `feat/m7` from a fresh `main` in both repos. Branches created 2026-12-21.
- [x] **Step 2: can `btree_gist` be created in Railway's Postgres?** Read-only, from the `tonalli-api` folder. It lists what the server offers and creates nothing:

  ```bash
  railway ssh --service Postgres -- sh -c 'psql -U "$PGUSER" -d "$PGDATABASE" -tAc "SELECT name, version, trusted, superuser FROM pg_available_extension_versions"' | grep btree_gist
  railway ssh --service Postgres -- sh -c 'psql -U "$PGUSER" -d "$PGDATABASE" -tAc "SELECT rolsuper FROM pg_roles WHERE rolname = current_user"'
  ```

  Good: one line for `btree_gist`, and it is trusted (`t` in the third column) or the user is a superuser. The API must connect with that same user: compare only the user name of its `DATABASE_URL`, and do not print the variable. **If it is not there, stop and tell Itzli before Task 8:** without it the constraint of design 8.4 does not exist, and the lock alone would be the only guarantee.

  2026-12-21: `btree_gist` is available in production and trusted, and the user of the database is a superuser.
- [x] **Step 3:** draw these boards in the canvas, with made-up data, in both themes. They are design 7.4:

  | Board | What it draws | Blocks |
  |---|---|---|
  | **B1** | Actividad in "7 d", "Año" and "Todo", 390 px, with the bars of design 5.3 and the line that says how they are grouped | 20, 21 |
  | **B2** | Entrenos in "Año" and "Todo", 390 px, with 12 months | 22 |
  | **B3** | Ejercicio in "Todo", 390 px, with more than 100 sessions | 23 |
  | **B4** | Informe at 320 px; in "Año", with the weeks of a row; and without stages | 26, 27 |
  | **B5** | Actividad, Entrenos and the Etapas card at 1280 px | 20, 21, 22, 24, 25 |
  | **B6** | "Comparar" off with "Ver informe" visible, 390 and 1280 px, also over an empty period | 28 |

- [x] **Step 4 (Itzli):** approve them. Each board blocks only its tasks. **Tasks 1 to 19 need no board.** If he changes one, write the change in the design before its task.

  2026-12-21: Itzli approved B1 to B6, with every recommendation. What they decided is in design 7.5.

**Done when:** the result of Step 2 is written here, and each board has its date of approval.

---

## Slice 1 (API): periods and comparison

### Task 1 (API): one function for the ranges

**Files:**
- Create: `src/rules/period.ts`, `src/rules/period.spec.ts`, `src/reports/period-query.ts`, `src/reports/period-query.spec.ts`
- Modify: `src/common/api-error.ts` (`INVALID_PERIOD`), `openapi.json`

**Interfaces:**
- Consumes: `addDays`, `mondayOf`.
- Produces, in `period.ts`:

  ```ts
  type PeriodKey = '7d' | '30d' | '90d' | 'ytd' | 'all';           // 'custom' arrives in Task 29
  interface DayRange { from: string; to: string }                  // both days included
  interface PeriodQuery { key: PeriodKey; compare: boolean }
  interface Period { key: PeriodKey; days: DayRange; weeks: DayRange | null; previous: DayRange | null }
  function resolvePeriod(query: PeriodQuery, asOf: string, firstDay: string | null): Period;
  function exerciseRange(query: PeriodQuery, today: string, firstDay: string | null): DayRange;
  function completeWeeks(range: DayRange): DayRange | null;        // from its first Monday to its last Sunday
  function weekCount(range: DayRange | null): number;              // 0 for null
  function lastSunday(asOf: string): string;                       // L of design 5.1
  ```

- Produces, in `period-query.ts`: `parsePeriodQuery(query: Record<string, unknown>, options?: { compare?: boolean }): PeriodQuery`. Without parameters, `{ key: '90d', compare: false }`. With `compare: false` in the options, the default, a `compare` in the query is refused.
- `weeks` is `null` without a complete week. `previous` is `null` in `ytd` and `all`, and without weeks.

- [x] **Step 1: Failing tests:**
  - The table of design 5.2, rows `7d`, `30d`, `90d` and `ytd`, with `asOf` 2026-06-16.
  - Today Sunday 2026-06-14 (`asOf` 06-13) → `7d` is 06-01 to 06-07. Today Monday 06-15 (`asOf` 06-14) → 06-08 to 06-14.
  - `ytd` with `asOf` 2026-01-01 → `days` is one day, `weeks: null`. With `asOf` 2026-01-10 → `weeks: null`; with 2026-01-11 → 01-05 to 01-11. With `asOf` 2025-12-31 (today is January 1) → the year is 2025.
  - A leap year: `30d` that crosses 2028-02-29 has 28 days of weeks and 30 of days.
  - `all` with `firstDay` on a Wednesday → `days` starts there and `weeks` on its Monday. `firstDay` in the current week → `weeks: null`. `firstDay: null` → the ranges of `90d`, with `previous: null`.
  - `exerciseRange`: `7d` ends today; `ytd` starts on January 1 of the year of today.
  - `completeWeeks`: Monday to Sunday → itself; Wednesday to Wednesday → what is inside; six days → `null`.
  - `parsePeriodQuery`: `period=8d`, an empty one, a repeated one (an array), `compare=yes`, `compare` when refused, and `from` or `to` with any of these keys → `INVALID_PERIOD`, 400. `compare=none` → `false`.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (count the current week as complete), all checks.
- [x] **Step 5: PR** `feat: turn a period into its days and weeks`.

### Task 2 (API): before, now and change

**Files:**
- Create: `src/rules/comparison.ts`, `src/rules/comparison.spec.ts`

**Interfaces:**
- Consumes: Task 1; `DayValue`, `average`, `round`, `mondayOf`.
- Produces:

  ```ts
  type Scope =
    | { kind: 'average'; before: DayRange | null; now: DayRange | null }
    | { kind: 'first_last'; within: DayRange | null };
  interface Compared { status: 'ok' | 'no_data_to_compare'; beforeRange: DayRange | null; nowRange: DayRange | null }
  interface MetricComparison extends Compared { before: number | null; now: number | null; change: number | null }
  interface RowsComparison<K extends string> extends Compared { rows: { key: K; before: number; now: number; change: number }[] }
  interface WeekCounts<K extends string> { weekStart: string; counts: Record<K, number> }   // only the weeks that have data
  const DAY_METRICS: Record<'weight' | 'bodyFat' | 'steps' | 'totalKcal' | 'sleepMin' | 'vo2max' | 'restingHr' | 'hrvSdnn',
                            { decimals: 0 | 1; minDays: 1 | 4 }>;                           // design 6.1 and 6.2
  function scopeOf(period: Period): Scope;
  function compareDays(days: DayValue[], metric: keyof typeof DAY_METRICS, scope: Scope): MetricComparison;
  function compareCounts<K extends string>(weeks: WeekCounts<K>[], keys: K[], scope: Scope): RowsComparison<K>;
  function changeOf(before: number, now: number, decimals: number): number;                 // of two rounded figures
  function comparedRanges(all: Compared[]): { beforeRange: DayRange | null; nowRange: DayRange | null };  // for first_last, design 8.2
  ```

- [x] **Step 1: Failing tests:** every line of the worked examples of design 6.2 is a case, and also:
  - Every column of its table, exactly at the limit and one week below; the two sides with different `N`; a side without weeks → `no_data_to_compare`.
  - 3 and 4 days of steps in a week → without data and with data. The average uses also the days of a week that did not reach 4.
  - The average is by days: a week with 1 weigh-in of 90 and a week with 3 of 86 → 87.
  - 92.34 and 90.86 → 92.3, 90.9 and −1.4. Equal figures → 0, never −0 (`Object.is`).
  - `first_last`: a metric that starts later finds its own first week; one week with data → `no_data_to_compare` with both ranges `null`; a last week older than `L`; workouts of one week, not averaged.
  - `compareCounts`: 12 sessions in the 6 weeks that exist and 39 in 13 → 2.0 and 3.0. No status `ok` → `rows: []`.
  - `comparedRanges`: the earliest and the latest week of those with `ok`; none → both `null`.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation checks (the change from the exact figures; divide by `N` and not by the weeks with data), all checks, 100% branches in `src/rules/`.
- [x] **Step 5: PR** `feat: compare two ranges by complete weeks`.

### Task 3 (API): the bars of any period

**Files:**
- Modify: `src/rules/activity-bars.ts`, `src/rules/activity-bars.spec.ts`, `src/reports/activity.service.ts`, `src/reports/activity.dto.ts`, `openapi.json`

**Interfaces:**
- Produces: `ActivityBar` gains `unit: 'day' | 'week' | 'month'`, also in `ActivityBarDto`. `activityBars(days: DayValue[], as90d: boolean): ActivityBar[]`: with `true`, the 9 weeks and 27 days of today; with `false`, the rule of design 5.3. The service passes `true` until Task 5.
- [x] **Step 1: Failing tests:** 7, 30 and 31 days → one bar per day. 32 → 5 weekly bars, the first one of 4 days, the last one ending on the last day. 90 with `false` → 13 weekly; 90 with `true` → the same bars as today, now with `unit`. 182 → 26 weekly; 183 → monthly, with the first and the last month cut by the period. A first week of 4 days needs 2 with data and a whole one 4; a month of 31 needs 16.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (count the weeks from the first day), all checks.
- [x] **Step 5: PR** `feat: group the activity bars by day, week or month`.

### Task 4 (API): `GET /body` by period

**Files:**
- Create: `src/reports/period.dto.ts`, `src/reports/first-day.ts`
- Modify: `src/reports/body.service.ts`, `src/reports/body.controller.ts`, `src/reports/body.dto.ts`, `src/reports/weekly-series.ts`, `test/body.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces, in `period.dto.ts`: `PeriodDto { key; range: RangeDto | null; firstDay: string | null }`, `PeriodComparisonDto { kind; beforeRange; nowRange }`, `MetricComparisonDto`, `RowsComparisonDto`, and the decorator `ApiPeriodQuery({ compare: boolean })`, which documents the parameters and the 400.
- Produces, in `first-day.ts`: `firstDay(db: DataSource, userId: string, screen: 'body' | 'activity' | 'training'): Promise<string | null>` (design 5.2).
- `BodyService.body(userId: string, query: PeriodQuery = DEFAULT_PERIOD, now = new Date())`, with `DEFAULT_PERIOD = { key: '90d', compare: false }` exported by `period-query.ts`. The calls with `now` as second argument in `test/` move it to the third place; what they expect does not change.
- The days read go from the earliest range needed (`previous`, or the 4 weeks before in `7d`) to `asOf`.

- [x] **Step 1: Failing e2e tests:**
  - Without parameters: every test of today passes, and there is `period`, `comparison: null` and `context: null`.
  - `7d` → one point, `context` with the four weeks before in the shape of `series`, `usualRange: null`. Other periods → `context: null`.
  - `compare=previous` in `90d`: a made-up history gives the shape of design 8.2, `now` equals `average`, and `now − before` is `change`.
  - `ytd` with `asOf` 2026-01-03 → 200, `series: null`, `period.range: null`, and no crash.
  - `all` starts at the first week with weight or body fat. A user without data, in every period → 200 with nulls and `firstDay: null`.
  - `?period=x` → 400 `INVALID_PERIOD`; no session → 401.
- [x] **Step 2:** watch them fail. **Step 3:** implement; `weeklySeries()` answers `null` with an empty list. **Step 4:** mutation check (compare against the 13 weeks before, but in days from `asOf`), all checks.
- [x] **Step 5: PR** `feat: serve body by period with its comparison`.

*`stages` joins this route in Task 10.*

### Task 5 (API): `GET /activity` by period

**Files:**
- Modify: `src/reports/activity.service.ts`, `src/reports/activity.controller.ts`, `src/reports/activity.dto.ts`, `test/activity.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces: `ActivityService.activity(userId, query = DEFAULT_PERIOD, now = new Date())`; `comparisons: Record<'totalKcal' | 'steps' | 'sleepMin' | 'vo2max' | 'restingHr' | 'hrvSdnn', MetricComparisonDto> | null`.

- [x] **Step 1: Failing e2e tests:**
  - Without parameters: the series, bars, goals, months and table of today.
  - `7d` on a Wednesday → the days reach yesterday and `nowRange` ends on the last Sunday.
  - The 7-day average of the first day of any period uses the 6 days before it.
  - Goals count only the days of the period. `fitnessMonthly` has 12 months and `last14` 14 days in every period.
  - `all` → monthly bars with `unit: 'month'`. The total of the comparison is `total_kcal`, not the active one.
  - `ytd` on January 1 and 2, and a user without data in every period → 200.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (count the goals over all the days read), all checks.
- [x] **Step 5: PR** `feat: serve activity by period with its comparison`.

### Task 6 (API): `GET /training` by period

**Files:**
- Create: `src/reports/training-weeks.ts`
- Modify: `src/reports/training.service.ts`, `src/reports/training.controller.ts`, `src/reports/training.dto.ts`, `test/training.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Consumes: Tasks 1, 2 and 4.
- Produces, in `training-weeks.ts`, both used by `/report`:
  - `workoutWeeks(db, userId, range: DayRange): Promise<WeekCounts<'strength' | 'cardio' | 'other'>[]>`: the weeks with their 7 days in `daily_summary`.
  - `setWeeks(db, userId, range: DayRange): Promise<WeekCounts<'all' | MuscleGroup>[]>`: from the week of the first Hevy workout on. `all` counts each `normal` and `failure` set once.
- `TrainingService.training(userId, query = DEFAULT_PERIOD, now = new Date())`; `workoutsComparison` and `setsComparison`, `null` without `compare`.

- [x] **Step 1: Failing e2e tests:**
  - Without parameters: the tests of today, except the one that expects `muscles: null` with an old Hevy history and no sets in 13 weeks. Now it is `weeks: 13` and six groups at 0 (P11). Without any Hevy workout it is still `null`.
  - `muscles.groups` of the period are the "Ahora" of `setsComparison` in `7d`, `30d` and `90d`.
  - A set of chest with triceps and shoulders → `all` 1, chest 1, arms 0.5, shoulders 0.5. A set of "Otro" is in `all`.
  - `setsComparison.rows`: `all` first, then the order of `muscles.groups`, and `other` only if one side is above 0.
  - The week in which the history starts, with fewer than 7 days, does not count for workouts.
  - Months: 6 in `7d`, `30d` and `90d`; in `ytd`, January to the month of `asOf`; 12 in `all`.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (`all` as the sum of the groups), all checks.
- [x] **Step 5: PR** `feat: serve training by period with its comparison`.

### Task 7 (API): `GET /exercises/:templateId` by period

**Files:**
- Modify: `src/reports/exercise.service.ts`, `src/reports/exercise.controller.ts`, `src/reports/exercise.dto.ts`, `test/exercise.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Consumes: `exerciseRange` and `parsePeriodQuery` (Task 1), `PeriodDto` (Task 4). `firstDay` is the first session of the exercise.
- Produces: `ExerciseService.exercise(userId, templateId, query = DEFAULT_PERIOD, now = new Date())`.

- [x] **Step 1: Failing e2e tests:** `7d`, `ytd` and `all` change `range` and `sessions`; `records` and `lastDay` are the same in every period; a session that beat an older one outside the period is not a record because of the cut; a session of today is in all of them; `compare` → 400.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (records from the sessions of the period), all checks.
- [x] **Step 5: PR** `feat: serve an exercise by period`.

  2026-12-21: with board B3 approved, the route also sends `points`, grouped by week above 40 sessions and by month above 40 weeks (design 7.4). Each point says whether it holds a record (`isRecord`), decided on 2026-12-21.

---

## Slice 2 (API): stages and report

### Task 8 (API): the stages, without overlaps

**Needs** the good result of Task 0, Step 2.

**Files:**
- Create: `src/database/migrations/<timestamp>-create-stages.ts`, `src/stages/stages.module.ts`, `src/stages/stages.controller.ts`, `src/stages/stages.repository.ts`, `src/stages/stage.ts`, `src/stages/stage.spec.ts`, `src/stages/stages.dto.ts`, `test/stages.e2e-spec.ts`
- Modify: `src/app.module.ts`, `src/common/api-error.ts`, `src/common/api-exception.filter.ts`, `openapi.json`

**Interfaces:**
- Produces: `GET /stages`, `POST /stages` and `DELETE /stages/:id` as design 8.4, still without `closeStageId` (an unknown field, 422).
- `stage.ts`: `StageInput { name; kind; startsOn; endsOn; note }`, `parseNewStage(body: unknown): StageInput`.
- `StagesRepository`: `list(userId)`, `find(userId, id): Promise<Stage | null>` (also `null` for a malformed id), `create(userId, input)`, `remove(userId, id)`.
- `ApiErrorDto.stage?: { id; name; startsOn; endsOn }`, only with `STAGE_OVERLAP`. `ApiError` takes it as a fourth, optional argument, and the filter sends it.
- The table is the SQL of design 8.4. `down()` drops the table and leaves the extension.

- [x] **Step 1: Failing tests:**
  - `parseNewStage`: each limit of design 8.4 and one step past it; a name with spaces around; February 30; an empty note → `null`; an unknown field.
  - `GET` → newest first, and `[]` without any. `POST` → 201 with the stage.
  - One that ends on the 26th and one that starts on the 27th → both saved; both on the 26th → 409. A second open one → 409. `stage` is the earliest one that overlaps, and its name is not in `message`.
  - Two overlapping `POST` at the same time, 20 times → always one 201 and one 409, never a 500.
  - The constraint alone, with an `INSERT` that goes around the repository → `23P01`.
  - Another user's stage: not in the list, not an overlap, and 404 on delete. Unknown and malformed id → 404.
  - No session → 401. Wrong `Origin` in `POST` and `DELETE` → 403.
- [x] **Step 2:** watch them fail. **Step 3:** implement, with the lock of design 8.4 in every write and `23P01` turned into the same 409. **Step 4:** mutation checks (`'[)'` in the range; no lock), all checks, and the migration down and up.
- [x] **Step 5: PR** `feat: save the stages of the process`. If it passes the size limit, split it in two: the table with `GET` and `DELETE`, then `POST`.

  2026-12-21: it was split into #75 (the table with `GET` and `DELETE`) and #76 (`POST`).

### Task 9 (API): edit a stage, and close the one before

**Files:**
- Modify: `src/stages/stage.ts`, `src/stages/stage.spec.ts`, `src/stages/stages.repository.ts`, `src/stages/stages.controller.ts`, `src/stages/stages.dto.ts`, `test/stages.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Produces: `PATCH /stages/:id`; `closeStageId` in `POST`. `parseStagePatch(body: unknown): Partial<StageInput>`. `create(userId, input, closeStageId?)`, `update(userId, id, patch)`.

- [x] **Step 1: Failing tests:** only the fields sent change; `null` clears `endsOn` and `note`; an `endsOn` before the saved `startsOn` → 422; a stage keeps its own dates → 200; moving it over another → 409. `closeStageId`: closes the day before and creates; if the new one overlaps a third, 409 and the old one is still open; already closed → decided by the overlap; of another user, unknown or malformed → 404 and nothing is created; in `PATCH` → 422. Wrong `Origin` in `PATCH` → 403.
- [x] **Step 2:** watch them fail. **Step 3:** implement, in one transaction. **Step 4:** mutation check (close outside the transaction), all checks.
- [x] **Step 5: PR** `feat: edit a stage and close the previous one`.

### Task 10 (API): the stages of the period in `/body`

**Files:**
- Modify: `src/stages/stages.repository.ts`, `src/stages/stages.module.ts`, `src/reports/reports.module.ts`, `src/reports/body.service.ts`, `src/reports/body.dto.ts`, `test/body.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Consumes: Tasks 4 and 8.
- Produces: `StagesRepository.touching(userId, range: DayRange): Promise<Stage[]>`, oldest first; `BodyDto.stages`, without the note.

- [x] **Step 1: Failing e2e tests:** one that touches only the first or the last day is in; one that ends the day before is not; they keep their real dates; a future one is not in; `7d` and a period without weeks → `[]`; another user's never.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (drop the `user_id` filter), all checks.
- [x] **Step 5: PR** `feat: add the stages to body`.

### Task 11 (API): `GET /report` by period

**Files:**
- Create: `src/reports/report.service.ts`, `src/reports/report.controller.ts`, `src/reports/report.dto.ts`, `test/report.e2e-spec.ts`
- Modify: `src/reports/reports.module.ts`, `openapi.json`

**Interfaces:**
- Consumes: `resolvePeriod`, `scopeOf`, `compareDays`, `compareCounts`, `comparedRanges`, `workoutWeeks`, `setWeeks`. For `all`, `firstDay` is the first row of `daily_summary`.
- Produces: `GET /report` → `ReportDto` as design 8.3, with `stage: null`. `ReportService.byPeriod(userId, query, now = new Date())`, over a private `metrics(userId, scope: Scope)` that Task 12 also uses.

- [x] **Step 1: Failing e2e tests:**
  - **In every period, with a history that has gaps and metrics that start on different days, the 10 figures equal those of `/body`, `/activity` and `/training` with `compare=previous`**, ranges included. "Ahora" of `sets` is the row `all`.
  - The 10 metrics, in order, also without data: 200, all `no_data_to_compare`.
  - `ytd` without a complete week → `range: null`, `weeks: 0`. `compare`, and an unknown `period` → 400. No session → 401.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (move the ranges of the report by one day), all checks.
- [x] **Step 5: PR** `feat: serve the report of a period`.

### Task 12 (API): `GET /report` by stages

**Files:**
- Modify: `src/reports/report.service.ts`, `src/reports/report.controller.ts`, `src/reports/report.dto.ts`, `src/reports/reports.module.ts` (if Task 10 did not), `test/report.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Consumes: Task 11; `StagesRepository.find`; `completeWeeks`, `lastSunday`.
- Produces: `ReportService.byStages(userId, stageId, against: string | 'first_week', now)`. `stageWeeks(stage, asOf): DayRange | null`, in `src/rules/period.ts`.

- [x] **Step 1: Failing tests:** `stageWeeks` with an open stage, one that starts on a Wednesday, one of 6 days and a future one → up to `L`, from the next Monday, `null`, `null`. Two stages, in both orders; `first_week` → `first_last` inside the stage; a stage without weeks → `weeks: 0` and ten `no_data_to_compare`. `stage` with `period`, one of the two alone, the same id twice, a repeated one → 400. Unknown, malformed and another user's, in both parameters → 404.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (`L` ignored in an open stage), all checks.
- [x] **Step 5: PR** `feat: compare two stages in the report`.

---

## Slice 3 (web): the base and Cuerpo

### Task 13 (web): the period lives in the address

**Files:**
- Create: `src/period.ts`, `src/period.test.ts`, `src/hooks/use-period.ts`, `src/hooks/use-period.test.tsx`
- Modify: `src/components/Navigation.tsx`, `src/components/AppShell.tsx`, `src/components/SessionDetail.tsx`, `src/components/SessionsCard.tsx`, `src/components/SessionsHeader.tsx`, `src/components/StaleSourceAlert.tsx`, `src/screens/InicioScreen.tsx`, `src/screens/CuerpoScreen.tsx`, `src/screens/ActividadScreen.tsx`, `src/screens/EntrenosScreen.tsx`, `src/screens/EjercicioScreen.tsx`, and their tests

**Interfaces:**
- Produces, in `period.ts`:

  ```ts
  type PeriodOption = '7d' | '30d' | '90d' | 'anio' | 'todo';       // 'fechas' arrives in Task 30
  interface Period { option: PeriodOption; compare: boolean }
  function readPeriod(params: URLSearchParams): Period;
  function writePeriod(params: URLSearchParams, period: Period): URLSearchParams;   // keeps the rest, leaves defaults out
  function keepPeriod(search: string, extra?: Record<string, string>): string;      // '' or '?…', for a link
  function apiQuery(period: Period): string;                                        // '' for the default, '?period=ytd&compare=previous'
  ```

- Produces, in `use-period.ts`: `usePeriod(): [Period, (next: Period) => void]`, which replaces the entry of the history and keeps the scroll; `useKeepPeriod(): (pathname: string, extra?: Record<string, string>) => To`. Every internal link uses it.

- [x] **Step 1: Failing tests:** every value of design 5.4 in both directions; an unknown value, `comparar=no`, and `desde` without `periodo=fechas` → the default, and the address is corrected without a new entry; `/cuerpo` alone is not rewritten; `sesion` survives a change of period, and the period survives opening a session, an exercise and its way back; the five sections, the wordmark and every link to Ajustes keep it; after an expired session it is still there; signing out clears it.
- [x] **Step 2:** watch them fail. **Step 3:** implement; nothing on the screen changes yet. **Step 4:** mutation check (`setParams({ sesion: id })` as today), checks.
- [x] **Step 5: PR** `feat: keep the period in the address`.

**Done when:** `grep -rnE 'to="/|to=\{\{|setParams\(' src --include='*.tsx'` finds no internal link outside the helper, except the redirect of `routes.tsx`.

### Task 14 (web): the new contract

**Files:**
- Create: `src/api/report.ts`, `src/api/stages.ts`, tests next to them
- Modify: `contract/openapi.json`, `src/api/contract.d.ts`, `vite.config.ts` (`/report`, `/stages`), `src/api/http.ts`, `src/api/http.test.ts`, `src/api/body.ts`, `src/api/activity.ts`, `src/api/training.ts`, `src/api/exercise.ts`, `src/test/body.ts`, `src/test/activity.ts`, `src/test/training.ts`, `src/test/exercise.ts`, `src/screens/CuerpoScreen.tsx`

**Interfaces:**
- Consumes: the API of Tasks 1 to 12 in `feat/m7`: `cp ../tonalli-api/openapi.json contract/ && pnpm gen:contract`.
- Produces: `getBody(period = DEFAULT, baseUrl = apiUrl)`, and the same in `getActivity`, `getTraining` and `getExercise(templateId, period)`. `getReport(query: { period: Period } | { stage: string; against: string })`. `getStages`, `createStage(input, closeStageId?)`, `updateStage(id, patch)`, `deleteStage(id)`. `ApiCallError.stage`, the stage of `STAGE_OVERLAP`.
- `series` of `/body` can be `null` now: Cuerpo treats it as a card without data until Task 17.

- [x] **Step 1: Failing tests:** the default asks for `/body`, without a query; another period adds it; `compare` never goes to `/exercises` or `/report`; `ApiCallError` keeps `stage` only when it comes; `DELETE` accepts a 204 without a body.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks, with `pnpm verify:contract`.
- [x] **Step 5: PR** `feat: read the period, report and stages routes`. Part 1 is tonalli-web#42; part 2 is #45 and #46.

  Split in two on 2026-12-21. Part 1 covers `/body` and `/stages`, so that Tasks 17 to 19 can start. Part 2 covers `/activity`, `/training`, `/exercises` and `/report`, after Task 12. Part 1 is tonalli-web#42.

### Task 15 (web): the selector and "Comparar"

**Files:**
- Create: `src/components/PeriodBar.tsx`, `src/components/PeriodBar.test.tsx`
- Add with the shadcn CLI: `toggle-group`, `switch`

**Interfaces:**
- Consumes: Task 13.
- Produces: `PeriodBar({ period, onChange, comparable = true })`. Without `comparable` there is no switch (Ejercicio, Informe). The references are the approved images of Cuerpo; "Ver informe" and the dates join in Task 28.

- [x] **Step 1: Failing tests:** five options and one always chosen, also when it is tapped again; the texts of design 7.1; changing the option keeps the switch; the group has a name for screen readers, and it works by keyboard; no switch without `comparable`.
- [x] **Step 2:** watch them fail. **Step 3:** implement: 44 px high, the switch under the selector on a phone and to its right from `lg`. **Step 4:** checks; 320, 390 and 1280 px, without sideways scroll.
- [x] **Step 5: PR** `feat: add the period selector`.

### Task 16 (web): the table with before, now and change

**Files:**
- Create: `src/components/ComparisonFigures.tsx`, `src/components/ComparisonTable.tsx`, `src/change.ts`, tests next to each

**Interfaces:**
- Produces: `formatChange(change: number, format: (value: number) => string, unit?: string): string` ("+0.5", "−1.4 kg", "Igual", "−1.0 puntos"). `ComparisonFigures({ comparison, format, unit, changeUnit? })`, the three columns under a chart. `ComparisonTable({ caption, rows, status, format })`, four columns, for Entrenos. Both take plain objects with the shape of design 8.2, declared here, so this task does not need the contract.
- With `first_last`, the dates of the weeks go under "Antes" and "Ahora".

- [x] **Step 1: Failing tests:** the real minus sign; "Igual" with 0; the change of the sleep in hours and minutes, also under one hour; no class of color in the change, up or down; `no_data_to_compare` → "Sin datos para comparar" in place of the figures; the dates only in `first_last`; each figure has its header for a screen reader.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (the hyphen as minus sign), checks.
- [x] **Step 5: PR** `feat: add the comparison table`.

### Task 17 (web): Cuerpo by period

**Files:**
- Create: `src/hooks/use-period-data.ts`, `src/hooks/use-period-data.test.tsx`
- Modify: `src/screens/CuerpoScreen.tsx`, `src/screens/CuerpoScreen.test.tsx`, `src/test/body.ts`

**Interfaces:**
- Consumes: Tasks 13 to 16.
- Produces: `usePeriodData<T>(load: () => Promise<T>, key: string): { state, retry, reload }`: loading, error, ready, and only the last answer counts. `reload` keeps what is on the screen. The next screens use it.

- [x] **Step 1: Failing tests:**
  - Changing the period shows the skeleton with the selector in place, and asks for the new one; **two quick changes with the answers in the wrong order show the last one** (Review Focus 1).
  - "Comparar": the table takes the place of "Promedio de las N semanas" and of the sentence about body fat; the note about the usual range stays.
  - One week → no "Promedio de las 1 semanas".
  - States of design 9: without any data, no selector; an empty period, "Sin pesajes en este periodo" with the selector; no complete week, its sentence; only one card with enough data to compare.
  - The first drawing is animated once, and not again on changing the period.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots: 30 d, 90 d, Año and Todo, with and without "Comparar", against the approved images.
- [x] **Step 5: PR** `feat: choose the period of cuerpo and compare it`.

### Task 18 (web): "7 d" in Cuerpo

**Files:**
- Modify: `src/charts/WeeklyLine.tsx`, `src/charts/WeeklyLine.test.tsx`, `src/screens/CuerpoScreen.tsx`, `src/screens/CuerpoScreen.test.tsx`

**Interfaces:**
- Produces: `WeeklyLine` takes `context?: Series | null`: the weeks before, in grey, on the same scale.
- [x] **Step 1: Failing tests:** four small grey dots and one blue; the grey line breaks at a week without data; the scale includes the grey weeks; the note explains them; no usual range; the week without weigh-ins → the empty card, although the ones before have data; `aria-label` separates the week from the ones before.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots.
- [x] **Step 5: PR** `feat: show the last week next to the four before`.

### Task 19 (web): the stages under the weight chart

**Files:**
- Create: `src/charts/StageBands.tsx`, `src/charts/stage-bands-geometry.ts`, tests next to each
- Modify: `src/charts/WeeklyLine.tsx`, `src/charts/WeeklyLine.test.tsx`, `src/screens/CuerpoScreen.tsx`, `src/screens/CuerpoScreen.test.tsx`

**Interfaces:**
- Consumes: `BodyDto.stages`; `CHARACTER` of `weekly-line-geometry.ts`.
- Produces: `placeStages(stages, mondays: string[], left: number, right: number): { id; name; text: string | null; left; right; continues: boolean }[]`. The week `i` goes from `i − 0.5` to `i + 0.5`. `text` is cut with "…" and `null` when there is no room.

- [x] **Step 1: Failing tests:** a stage that starts on a Wednesday starts inside its week; one from before the chart is cut at its edge; an open one reaches the end with a straight right side; days between two leave a gap; a name of 60 characters without spaces is cut; without room, the note says "La última es …"; no stages → no room for them and no sentence; a description with every name and its dates; only the weight card has them.
- [x] **Step 2:** watch them fail. **Step 3:** implement, one color for every kind. **Step 4:** checks and screenshots with one, three and no stages.
- [x] **Step 5: PR** `feat: draw the stages under the weight`. Built in tonalli-web#51, with the fix #52.

---

## Slice 4 (web): Actividad, Entrenos and Ejercicio

### Task 20 (web): Actividad by period

**Files:**
- Modify: `src/screens/ActividadScreen.tsx`, its test, `src/charts/BarsWithAverage.tsx`, its test, `src/charts/bars-geometry.ts`, its test, `src/test/activity.ts`

**Interfaces:**
- Consumes: `PeriodBar`, `usePeriodData`, `unit` of each bar.
- Produces: `placeBars` decides the width by `unit` and no longer by comparing the dates.

- [x] **Step 1: Failing tests:** 7, 30, 36 and 37 bars fit at 390 px without touching; a first week of one day is a week; a month reads "marzo de 2026"; the line that says how the bars are grouped, for each `unit`, with the text of B1; the empty cards say "en este periodo"; "Condición física" and the last 14 days do not change; no data at all → the empty screen of today; a user with only the monthly metrics still sees them; the last of two quick answers wins.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots of the five periods.
- [x] **Step 5: PR** `feat: choose the period of actividad`. Built in tonalli-web#48.

### Task 21 (web): the comparison in Actividad

**Files:**
- Modify: `src/screens/ActividadScreen.tsx`, its test, `src/components/FitnessCard.tsx`, its test

- [x] **Step 1: Failing tests:** the three figures in each daily card, energy with `totalKcal`; in "Condición física", under each chart in place of the reference to another month, and the subtitle that says that the lines are of 12 months; with "Comparar" off, the reference of today; one metric without enough data and the others with it; cards in a row keep the same height.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots.
- [x] **Step 5: PR** `feat: compare the activity with the period before`. Built in tonalli-web#49.

### Task 22 (web): Entrenos by period

**Files:**
- Modify: `src/screens/EntrenosScreen.tsx`, its test, `src/charts/MonthlyCounts.tsx`, its test, `src/components/MuscleSetsCard.tsx`, its test, `src/test/training.ts`

**Interfaces:**
- Consumes: `ComparisonTable`, `PeriodBar`, `usePeriodData`.

- [x] **Step 1: Failing tests:** 1, 6 and 12 months; the table of workouts with its three rows; the one of sets with "Todas" first, "Otro" only when it comes, and the note of why they do not add up; the figures of the groups are "Ahora"; the sessions do not change with the period, do not load again, and keep their place and the open one; **"Sincronizar ahora" with 30 d loads 30 d again** (Review Focus 2); a week without training shows 0 and not an empty card; the last of two quick answers wins.
- [x] **Step 2:** watch them fail. **Step 3:** implement; `/training` and `/workouts` stop loading as one. **Step 4:** checks and screenshots.
- [x] **Step 5: PR** `feat: choose the period of entrenos and compare it`. If it passes the size limit, split it: the period, then the tables. Split into tonalli-web#53 and #55.

### Task 23 (web): Ejercicio by period

**Files:**
- Modify: `src/screens/EjercicioScreen.tsx`, its test, `src/charts/SessionLines.tsx`, `src/charts/SessionBars.tsx`, their tests, `src/test/exercise.ts`

- [x] **Step 1: Failing tests:** the selector without "Comparar"; the records stay in place and do not load again while the charts do; "12 sesiones en este periodo" in place of "en 90 días"; an empty period with the day of the last session; 150 sessions at 390 px, as B3; the way back keeps the period, `comparar` and `sesion`.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots of 90 d and Todo.
- [x] **Step 5: PR** `feat: choose the period of an exercise`. Built in tonalli-web#56.

---

## Slice 5 (web): stages and report

### Task 24 (web): Etapas in Ajustes, list and add

**Files:**
- Create: `src/components/StagesSettings.tsx`, `src/components/StageForm.tsx`, `src/stage-names.ts`, `src/test/stages.ts`, tests next to each
- Add with the shadcn CLI: `dialog`, `select`, `textarea`
- Modify: `src/screens/AjustesScreen.tsx`

**Interfaces:**
- Consumes: `getStages`, `createStage`.
- Produces: `StageForm({ stage?, onSaved, onClose })`; `KIND_NAMES`; `stageDates(stage, today): string`.

- [x] **Step 1: Failing tests:** loading, error with "Reintentar", "Aún no tienes etapas", and the list, newest first; the card goes after Hevy and Metas, which do not change; Nombre, Tipo and Inicio are required, and each error is next to its field; Fin before Inicio is refused; **two quick taps on "Guardar" send one request** (Review Focus 3); if the API fails, the form stays open with what was written; saved → the dialog closes, the list has it, and the focus goes back to "Agregar etapa"; a name of 60 characters without spaces at 320 px.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks, screenshots, and by keyboard.
- [x] **Step 5: PR** `feat: add stages in ajustes`. Built in tonalli-web#47.

### Task 25 (web): edit, delete, and the overlap

**Files:**
- Create: `src/stage-overlap.ts`, `src/stage-overlap.test.ts`
- Modify: `src/components/StageForm.tsx`, `src/components/StagesSettings.tsx`, their tests

**Interfaces:**
- Consumes: `ApiCallError.stage`, `updateStage`, `deleteStage`, `createStage(input, closeStageId)`.
- Produces: `overlapMessage(other, startsOn: string): { field: 'startsOn' | 'endsOn'; text: string; canClose: boolean }`.

- [x] **Step 1: Failing tests:** the four sentences of design 8.4, with their field; with a day in another month and in another year; "Terminarla el …" only when adding, and one tap sends the form with `closeStageId`; changing a date removes the error; deleting asks first, with the focus on "Cancelar", and says what goes and what stays; a stage deleted in another tab → "Esta etapa ya no existe" and the list loads again.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots of each error, against the approved images.
- [x] **Step 5: PR** `feat: edit stages and solve their overlaps`. Built in tonalli-web#50.

### Task 26 (web): Informe by periods

**Files:**
- Create: `src/screens/InformeScreen.tsx`, `src/components/ReportTable.tsx`, `src/report-metrics.ts`, `src/test/report.ts`, tests next to each
- Modify: `src/routes.tsx`, `src/period.ts`, `src/period.test.ts`

**Interfaces:**
- Consumes: `getReport`, `PeriodBar` without `comparable`, `formatChange`, `usePeriodData`.
- Produces: the route `/informe`; `reportLink(search: string, from: 'cuerpo' | 'actividad' | 'entrenos'): To`, in `period.ts`; the names, units and four groups of the 10 metrics in `report-metrics.ts`.

- [x] **Step 1: Failing tests:** the 10 rows in their four groups, with the units of design 6.1; the link at the top goes back to the screen of `de`, with the period and `comparar`; without `de`, or with an unknown one, to Cuerpo; no section is marked; the two ranges in one line; in Año and Todo, a row with other weeks says them under its name; under 375 px the name is on its own line and is still the header of its three figures; a report without any data; the last of two quick answers wins.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots, also at 320 px.
- [x] **Step 5: PR** `feat: add the report of a period`. Built in tonalli-web#54.

### Task 27 (web): Informe by stages

**Files:**
- Create: `src/components/StagePicker.tsx`, its test
- Modify: `src/screens/InformeScreen.tsx`, its test, `src/period.ts`, `src/period.test.ts`

**Interfaces:**
- Consumes: `getStages`, `getReport({ stage, against })`, `select`.
- Produces: `vista`, `ahora` and `antes` in the address (design 5.4); `defaultStages(stages, today): { now: string; before: string | 'inicio' }`.

- [x] **Step 1: Failing tests:** the defaults of design 7.2 with one, two and three stages, and with a future one, which is never the default; only future ones → the latest of them, with "0 semanas"; the first option of "Antes" compares with its own first week; the stage of "Ahora" is disabled in "Antes", and choosing the one of "Antes" in "Ahora" moves "Antes" to the first option; an id that no longer exists → the default, and the address is corrected; no stages → the text and the link to Ajustes; "Periodos" keeps its period on coming back; a name of 60 characters at 320 px.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots.
- [x] **Step 5: PR** `feat: compare two stages in the report`. Built in tonalli-web#57.

### Task 28 (web): "Ver informe", always visible

**Files:**
- Modify: `src/components/PeriodBar.tsx`, its test, `src/screens/CuerpoScreen.tsx`, `src/screens/ActividadScreen.tsx`, `src/screens/EntrenosScreen.tsx`, and their tests

**Interfaces:**
- Consumes: Tasks 17, 20 to 22 and 26 (`reportLink`).
- Produces: `PeriodBar` takes `report?: 'cuerpo' | 'actividad' | 'entrenos'` and `dates?: { before: Range; now: Range } | null`. Without `report`, as in Ejercicio and in Informe, there is no button.

- [x] **Step 1: Failing tests:** the button with the switch on **and off**, while loading, after an error and over an empty period; not without any data, nor in Ejercicio; its link keeps the period and says where it comes from; the dates only with the switch on, and only the button when there are none; turning the switch on does not move the cards; in Año, the dates are those of `comparison`.
- [x] **Step 2:** watch them fail. **Step 3:** implement as design 7.1. **Step 4:** checks and screenshots, on and off, at 320, 390 and 1280 px.
- [x] **Step 5: PR** `feat: open the report from every section`. Built in tonalli-web#59.

---

## Slice 6: dates of your choice, the last piece

### Task 29 (API): `period=custom`

**Files:**
- Modify: `src/rules/period.ts`, `src/reports/period-query.ts`, their specs, `src/reports/period.dto.ts`, `test/body.e2e-spec.ts`, `test/activity.e2e-spec.ts`, `test/exercise.e2e-spec.ts`, `test/report.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Produces: `PeriodKey` gains `'custom'`, and `PeriodQuery` gains `from?: string; to?: string`. `parsePeriodQuery(query, { compare, now })`: `now` for the limit of yesterday.

- [x] **Step 1: Failing tests:** the `custom` row of design 5.2; from Wednesday to Wednesday, one day, and six days without a complete week → `weeks: null`, 200, and both ranges `null` in the comparison; whole weeks; 90 days of your choice → 13 weekly bars, not those of `90d`. One date missing, February 30, `from` after `to`, `to` today, 1,831 days, and dates with another key → 400. `/report` equals the screens also here.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (the previous period in days), all checks.
- [x] **Step 5: PR** `feat: accept a period of two dates`.

### Task 30 (web): the calendar button

**Files:**
- Create: `src/components/DatesDialog.tsx`, its test
- Modify: `src/period.ts`, `src/period.test.ts`, `src/components/PeriodBar.tsx`, its test, contract files

**Interfaces:**
- Produces: `PeriodOption` gains `'fechas'`, and `Period` gains `from?: string; to?: string`. `readPeriod(params, today)`: the limit is yesterday.

- [x] **Step 1: Failing tests:** the button is next to the selector, looks chosen with `fechas`, and is also in Ejercicio and Informe; the dialog with the sentence of design 7.1, yesterday as the maximum, and the dates of the period on the screen; an empty date, out of order or over 1,830 days cannot be sent, and says why; "Cancelar" changes nothing; an address with impossible dates → 90 d, corrected; the text of the switch; the links keep `desde` and `hasta`; the selector and the button fit at 320 px.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks, screenshots, and by keyboard.
- [x] **Step 5: PR** `feat: choose a period by its dates`. Built in tonalli-web#60.

---

## Task 31 (web): end to end, and how fast "Todo" is

**Files:**
- Create: `playwright.config.ts`, `e2e/period.spec.ts`, `e2e/seed.sql`
- Modify: `package.json` (`test:e2e`, `@playwright/test`), `vite.config.ts` (Vitest only reads `src/`), `.gitignore`, `README.md`

**Interfaces:**
- `e2e/seed.sql` fills three made-up years of `daily_summary` up to yesterday, some Hevy workouts and three stages, for the user of `E2E_EMAIL`. It refuses a database that is not the local one of `docker-compose.yml`. It is loaded again before each run, because the next rebuild of the API replaces those rows.
- Only local, never in CI.

- [x] **Step 1:** the test: sign in, see Inicio, open Cuerpo, change to 30 d, turn "Comparar" on, go to Actividad and see the same period, open the report and come back, reload.
- [x] **Step 2:** break it on purpose (a link without the period) and watch it fail.
- [x] **Step 3:** measure `/activity?period=all`, `/report?period=all` and `/body?period=all` with that data, 20 times each: time and size. The goal is 300 ms (tech spec 15). Write the figures in the PR. If one does not reach it, stop and tell Itzli before Task 32.
- [x] **Step 4: PR** `test: check the period end to end`. Remove the container and the volume. Built in tonalli-web#58.

---

## Task 32: to production, and close M7

- [x] **Step 1:** bring `main` into `feat/m7` in both repos. Run all the checks and the whole app, web and API together, with a made-up user, with data and without it: **every state of design 9, in both themes.** Tick them in a list in the final PR.
- [x] **Step 2: the live web with the new API.** Run the web of `main` against the API of `feat/m7`: Inicio, Cuerpo, Actividad, Entrenos and an exercise look as today.
- [x] **Step 3:** open the PR `feat/m7` → `main` in tonalli-api. **Itzli merges.** Check the deploy with its migration, `/health` 200, and 401 without a session in `/body`, `/report` and `/stages`. Open the live web once.

  2026-12-21: tonalli-api#95 merged. Railway's deploy succeeded and applied the `CreateStages` migration; `/health` answers 200, and `/body`, `/report` and `/stages` answer 401 without a session.
- [x] **Step 4:** then the one of tonalli-web. **Itzli merges.** Open `/cuerpo?periodo=30d&comparar=si`, `/informe` and `/ajustes` directly by address, and reload.

  2026-12-21: tonalli-web#64 merged and Vercel's deploy is ready. The three addresses load directly and after a reload.
- [x] **Step 5: one comparison of real data, checked with SQL.** Weight and steps of 90 d, and one pair of stages once he has them: a read-only query against the app. **Outside the repo:** the note only says whether they match.

  2026-12-21: weight and steps of 90 d, and one stage against another, match the read-only query.
- [x] **Step 6 (Itzli):** on the iPhone, in both themes: the five periods in the three sections, "Comparar", create his stages, close an open one with the button, see them in Cuerpo, and compare two in the report. His stages stay in the app: their names go in no document.

  2026-12-21: Itzli checked it on the iPhone in both themes and created his stages.
- [x] **Step 7:** check that the images of every phase are in the private `posts/` folder: boards with their options, built screens at 390 and 1280 px in both themes, and any before and after. Made-up data only.

  2026-12-21: the private folder has the boards, the building and the final screens, each in its own folder with images.
- [x] **Step 8: PR** `docs: close m7`, with what design 12 asks for:
  - `docs/specs/2026-12-18-tonalli-visual-research.md`: the stages as a row of bands under the axis, and "Compare with…" replaced by the switch and the report.
  - `docs/roadmap.md`: M7 closed, and what goes next.
  - `README.md` of both repos: the new routes, screens and commands.
  - The boxes of this plan, and what changed while building it.
  - `docs/learnings/<date>-m7-periods.md`: a draft for Itzli to correct, without real counts.
  - The comment of the `daily_summary` migration announces a `stage_id`. An applied migration is not edited: the learning note says why the column does not exist.

**PRs:** 13 partial in the API and 18 in the web, 2 final and 1 of documents. The splits allowed in Tasks 8 and 22 would add two.

## What changed while building

- **Task 8 was split** into #75 (the table with `GET` and `DELETE`) and #76 (`POST`), as the task allowed.
- **Task 14 was split** so that Cuerpo could start before the report existed: part 1 (tonalli-web#42) read `/body` and `/stages`, and part 2 (#45 and #46) read the other screens and `/report`, after Task 12.
- **Task 22 was split** into tonalli-web#53 (the period) and #55 (the tables), as the task allowed.
- **Ejercicio groups its points (B3).** With board B3 approved, Task 7 also sends `points`: one per session up to 40, then one per week, then one per month (design 7.5). #86 added `isRecord`, true when any session of the group is a record.
- **The months of a period of two dates.** Task 29 left `/training` with 6 months in `custom`. #91 shows the months that the two dates touch, at least 6 and at most 12 (design 7.5).
- **The sets card of a period without sets.** The API still sends the six groups at 0 (P11), and the comparison table shows 0 in "Ahora". When every group is 0, the card says "Sin series de Hevy en estas semanas" in place of six bars at 0 (tonalli-web#63).
- **The close documents went first.** Step 8 of Task 32 was written into `feat/m7` before the final PRs to `main`, so each final PR carries its documents. Task 32 stayed open until the deploy and Itzli's check on the iPhone; a last `docs: close m7` PR to `main` ticked it.

In all, 16 feature PRs in the API and 22 in the web (one of them a fix and one the end-to-end test), plus 4 of documents in the API.

**After the final PRs, in `main`:**

- **HTTP compression** (tonalli-api#97). The `compression` package answers with Brotli or gzip for any response over 1 KB, which answers the open question of Task 31 about the size of `/activity?period=all`.
- **Weigh-ins before the other metrics** (tonalli-api#98). The history import takes `--weigh-ins-from`, so weigh-ins can start before the first day of the other metrics (ADR-0005, runbook `health-history-import.md`).
- **Rule 1 stays as it is:** the weigh-in of the day is still the first one before noon.
- **For later, not M7:** when the period changes, the charts would do a short crossfade of about 200 to 250 ms instead of drawing their entrance again (section 7 of `2026-12-21-horizonte-2-design.md` changes when it is built); a new visual design for Informe; and a button for the profile and to sign out. They are in the roadmap.

## Where each part of the design is

| Design | Tasks |
|---|---|
| 1, "Done means" | 1: 13, 31. 2: 11. 3: 2, 16. 4: 24, 27, 32. 5: 32 |
| 5.1, 5.2 Ranges | 1, 29 |
| 5.3 Each screen, bars, "7 d" | 3 to 7, 17, 18, 20 to 23 |
| 5.4 Address | 13, 26, 27, 30 |
| 6.1 to 6.3 Comparison | 2, 4 to 6, 16 |
| 6.4 Stages | 12 |
| 7.1 Selector, dates and "Ver informe" | 15, 28, 30 |
| 7.2 Cards, bands and report | 16 to 23, 26, 27 |
| 7.3 Etapas in Ajustes | 24, 25 |
| 7.4 Boards | 0 |
| 7.5 Decisions of the boards | 7 (API), 22, 23, 24, 26 to 28 |
| 8.1, 8.2 Period in the routes | 1, 4 to 7, 10, 14, 29 |
| 8.3 `/report` | 11, 12 |
| 8.4 `/stages` | 8, 9, 25 |
| 9 States | 17, 20 to 28, and all of them again in 32 |
| 10 Tests | In each task; end to end in 31; by hand in 32 |
| 11 Risks | `btree_gist` 0; speed 31; thin bars B3 and 23; the rest in the tests |
| 12 Other documents | 32 |
