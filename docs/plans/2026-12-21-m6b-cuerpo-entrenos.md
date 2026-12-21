# M6b: Cuerpo, Entrenos and Ejercicio. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status:** Itzli approved the 13 decisions on 2026-12-21 (spec, section 2). He approved the boards of Task 0 the same day, with the changes written there. Built and live the same day (Task 15). **[D4]** in a title means the task depends on decision 4: if that answer changes, change the task before starting it.

**Goal:** Cuerpo, Entrenos and Ejercicio live on the iPhone with real data, each one API plus web.

**Architecture:** Three slices: **Cuerpo** (`GET /body`), **Entrenos** (`GET /training`, `GET /workouts`, `GET /workouts/:id`, the existing `POST /sync/hevy`) and **Ejercicio** (`GET /exercises/:templateId`). The API reads `daily_summary` and the workout tables with hand-written SQL and applies pure functions from `src/rules/`. The web only draws.

**Tech Stack:** as M6a after Horizonte 2: NestJS 11, TypeORM 0.3 with plain SQL, Postgres 18, Jest; React 19, Tailwind 4, shadcn with the Obsidiana preset, shadcn `Chart` (Recharts 3.8), React Router 7, native `fetch`, Vitest.

**Spec:** `docs/specs/2026-12-21-m6b-design.md`. Look and motion: `docs/specs/2026-12-21-horizonte-2-design.md`.

## Global Constraints

- **Branches:** partial PRs go to `feat/m6b`, one branch with that name in each repo, created from a fresh `main`. At the end, one PR per repo goes to `main`, **API first**. Only `main` deploys. Itzli approves and merges; Claude never merges.
- Each task is one small PR: one concept, about 200 hand-written lines. If a task passes that by much, split it. The description says what, why and the discarded alternative, and has 2 or 3 comprehension questions.
- TDD: show the test failing first, and make one mutation check per rule (break the rule on purpose and see a test fail).
- Everything in the repos is in English except user-facing text (es-MX). Conventional Commits. No `Co-Authored-By` or attribution lines.
- **Public repos:** no real health values, weight limit, exercise history, device names or email in code, tests, fixtures, screenshots or PRs. Made-up numbers only.
- **The approved images are a guide, never a source of data.** No number, date, session or exercise name is copied from them. They do not enter the repos.
- `null` means no data and 0 is a value. The web never computes an average, a sum or a record.
- Days in `America/Mexico_City`. `asOf` is yesterday; only the list of sessions and Ejercicio include today.
- **No migration in this plan.** If a task seems to need one, stop and ask.
- shadcn components with their default classes; only tokens for color; text at 24 px and cards at 16 px from the edge; 44 px touch targets; chart text of 12 px or more; one `h1` per screen; cards in a row have the same height.
- **Every screen PR** carries built screenshots at 390 and 1280 px, light and dark, with made-up data, and a table of differences with the reference, each one marked as decided or pending. The pairs with the reference are shown to Itzli outside the repo.
- **No code for a screen or state without an approved reference** (Task 0).
- In a web PR: `cp ../tonalli-api/openapi.json contract/ && pnpm gen:contract`, with `tonalli-api` on `feat/m6b`, and add the new paths to the Vite proxy.
- Checks. API: `pnpm typecheck && pnpm lint && pnpm build && pnpm openapi:export && pnpm test`. Web: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Remove the Docker containers and volumes when done.

## Review Focus

1. **A user without data:** the three new `GET` routes that need no id answer 200 with nulls and empty lists, and the screens show their empty state. Never a crash or `NaN` (Tasks 2, 6, 7).
2. **The same number in two screens:** strength of the month in Inicio and in Entrenos (Task 6), and the weekly weights of `/home` and `/body` (Task 2).
3. **Nothing counted twice, nothing lost in silence:** merged copies, orphan copies, two muscles of one group, and muscles outside the six groups (Tasks 5, 6, 7).
4. **Another user's data:** an id that belongs to someone else answers 404, the same as one that does not exist (Tasks 7, 8, 12).
5. **23:30 in Mexico City:** a session at that hour belongs to that day, not to the next one in UTC (Task 7).

---

## Task 0 (before any code): decisions and drawings

- [x] **Step 1 (Itzli):** answer the 13 decisions of the spec, section 2. Write the answers in the spec, and change its status to approved.
- [x] **Step 2:** draw the three boards of the spec, section 6, in the canvas, with made-up data: Cuerpo, Entrenos, Ejercicio. Both themes at 390 px; Entrenos also at 1280 px.
- [x] **Step 3 (Itzli):** approve the images. Each board blocks only its own screen: Cuerpo blocks Task 3, Entrenos blocks Tasks 10 and 11, Ejercicio blocks Tasks 13 and 14. The API tasks need only Step 1.

  *Approved 2026-12-21, with two changes to what was drawn:*
  - *Cuerpo: no note with the dates of a gap under the chart. The chart already says it over the gap. The accessible label keeps the dates.*
  - *Ejercicio without sessions in 90 days: one empty card, not two.*

  *Approved as drawn: the open session at 1280 px has the background of the active navigation item and a bold name; without a Hevy key, "Conectar Hevy" takes the place of the button; "Hevy, hace 2 horas" instead of the long sentence.*

---

## Slice 1: Cuerpo

### Task 1 (API): the usual range is the middle half [D4]

**Files:**
- Create: `src/reports/weekly-series.ts`
- Modify: `src/rules/weekly.ts`, `src/rules/weekly.spec.ts`, `src/reports/home.service.ts`, `src/reports/home.dto.ts`, `test/home.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Produces: `usualRange(weeks: Pick<Week, 'value' | 'complete'>[]): { low: number; high: number } | null`, same signature, new rule. `weekly-series.ts` exports what `HomeService` has today as private functions: `roundedWeeks(days: DayValue[], asOf: string): Week[]` and `weeklySeries(weeks: Week[], missing: string): SeriesDto`, where `missing` is the start of the gap text (`'Sin pesajes'`).
- `usualRange` leaves `HomeDto`. The web does not read it, so the old web keeps working with the new API.

- [x] **Step 1: Failing tests:** weeks 80, 81, 82, 83, 84 → `{ low: 81, high: 83 }`; the same values in another order → the same; 80, 81, 82, 83 → `{ low: 80.8, high: 82.3 }` (interpolated, one decimal); 3 weeks → `null`; null weeks and incomplete weeks do not count; all weeks equal → `low` equals `high`. `GET /home` has no `usualRange`, and its `weightSeries` does not change.
- [x] **Step 2:** watch them fail. **Step 3:** implement; move the two functions without changing them. **Step 4:** mutation check (percentiles 0 and 100), all checks.
- [x] **Step 5: PR** `feat: make the usual range the middle half of the weeks`, tonalli-api#61.

### Task 2 (API): `GET /body` [D2, D3, D5]

**Files:**
- Create: `src/reports/body.service.ts`, `src/reports/body.controller.ts`, `src/reports/body.dto.ts`, `test/body.e2e-spec.ts`
- Modify: `src/reports/reports.module.ts`, `openapi.json`

**Interfaces:**
- Consumes: Task 1; `UserSettingsRepository`; `yesterdayInMexicoCity`.
- Produces: `GET /body` → `BodyDto`, exactly as the spec, section 4. `BodyService.body(userId, now = new Date())`.

- [x] **Step 1: Failing e2e tests:**
  - No session → 401. No data → 200, every figure `null`, 13 null points, one gap of 13 weeks.
  - 13 complete weeks; the current week is not a point and does not change `latest`.
  - `latest` is the last week **with** data: if the last complete week is empty, the one before, with its own `weekStart`.
  - `average` divides by days: a week with 1 weigh-in of 90 and a week with 3 of 86 → 87, not 88.
  - `change`: first week with data 28.0 and last one 27.4, 12 weeks apart → `{ delta: -0.6, weeks: 12 }`; only one week with data → `null`.
  - A week with weight and no body fat → a gap only in body fat, with the text "Sin mediciones, 1 semana".
  - No limit → `limitKg: null`.
  - The last 12 points of `/body` equal the 12 of `/home` (Review Focus 2).
- [x] **Step 2:** watch them fail. **Step 3:** one query over `daily_summary`, then the Task 1 functions. **Step 4:** mutation check (average of the weekly averages), all checks.
- [x] **Step 5: PR** `feat: serve weekly weight and body fat`, tonalli-api#62.

### Task 3 (web): the weekly line with a scale, and the weight card [D2, D3, D4, D5, board]

**Files:**
- Create: `src/api/body.ts`, `src/charts/WeeklyLine.tsx`, `src/charts/weekly-line-geometry.ts`, `src/screens/CuerpoScreen.tsx`, `src/test/body.ts`, tests next to each
- Modify: `src/routes.tsx`, `src/test/home.ts`, `contract/openapi.json`, `src/api/contract.d.ts`, `vite.config.ts`

**Interfaces:**
- Consumes: `GET /body`; `gapsOf`, `monthTicks`, `HatchPattern`, `useSize`, `useFirstTime`.
- Produces: `WeeklyLine({ name, series, format, limit?, band?, animate? })`. `lineScale(values: number[], limit: number | null): { bottom: number; top: number; lines: number[] }`: 1 to 3 round lines, does not start at 0, always includes the limit. A line too close to the limit is left out, so its number does not touch the text of the limit. Route `/cuerpo`, **without** a link in the navigation yet.

- [x] **Step 1: Failing tests:** `lineScale` with equal values, with a range of 0.4 and of 12, and with the limit above and below the data; the line breaks at a null week and the gap is hatched; a `lowConfidence` week has a hollow dot and its note; no band → no label and no note; no limit → no line and a link to Ajustes; the card says which week its figure is; the note does not mention stages; `aria-label` says the first and last value, the limit and the gaps.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks, and compare with the reference in both themes and sizes, with the edge cases of the board.
- [x] **Step 5: PR** `feat: add the weekly weight to cuerpo`, tonalli-web#23.

### Task 4 (web): body fat, states and the Cuerpo link

**Files:**
- Modify: `src/screens/CuerpoScreen.tsx`, its test, `src/components/Navigation.tsx`, `src/components/Navigation.test.tsx`

- [x] **Step 1: Failing tests:** the body fat card with "0.6 puntos menos que hace 12 semanas", "más" when it goes up, "igual" with 0 and no sentence with `null`; no band and no limit in it; loading, error with "Reintentar", no data at all, and only one card without data; "Cuerpo" is a link; on a phone only the first card moves, and nothing moves on return.
- [x] **Step 2:** watch them fail. **Step 3:** implement; two cards side by side from `xl`, with the same height. **Step 4:** checks and screenshots.
- [x] **Step 5: PR** `feat: complete cuerpo with body fat and its states`, tonalli-web#24.

---

## Slice 2: Entrenos

### Task 5 (API): training rules [D6]

**Files:**
- Create: `src/rules/activity-kind.ts`, `src/rules/muscle-groups.ts`, `src/rules/sets.ts`, and their `.spec.ts`

**Interfaces:**
- Produces:
  - `activityKind(activityType: string): 'strength' | 'cardio' | 'other'`. Input is the normalized type of `normalizeActivityType`.
  - `MuscleGroup = 'legs' | 'back' | 'chest' | 'shoulders' | 'arms' | 'core' | 'other'`. `muscleGroup(muscle: string): MuscleGroup`. `setShares(primary: string, secondary: string[]): Map<MuscleGroup, number>`.
  - `TrainingSet { setType; weightKg; reps; durationS; distanceM }`, numbers or `null`. `bestSet(sets): TrainingSet | null`. `volumeKg(sets): number | null`. `workingSets(sets): TrainingSet[]` (without warm-ups).

- [x] **Step 1: Failing tests:**
  - `strength`, `walking`, `cardio_dance`, `stair_climbing` → strength, cardio, cardio, cardio; `yoga` and an unknown name → other.
  - `setShares('quadriceps', ['glutes', 'hamstrings'])` → legs 1 (not 2). `('chest', ['triceps', 'biceps'])` → chest 1, arms 0.5. `('full_body', [])` → other 1. An unknown muscle → other.
  - The 20 names of Hevy's list have a group (the list is in Hevy's OpenAPI, `MuscleGroup`).
  - `bestSet`: 40 × 9 beats 45 × 6; 40 × 9 against 45 × 8 (both 360) → 45 × 8; a warm-up never wins; without weight, 15 repetitions beat 12; only time → the longest; no sets → `null`.
  - `volumeKg`: 40 × 10 as a warm-up plus 60 × 5 → 700; a set without weight adds nothing; no set with both → `null`, not 0; weight 0 → 0.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation checks (add every muscle; count warm-ups in the best set), all checks, 100% branches in `src/rules/`.
- [x] **Step 5: PR** `feat: add muscle group and set rules`, tonalli-api#63.

### Task 6 (API): `GET /training` [D1, D2, D6, D10]

**Files:**
- Create: `src/reports/training.service.ts`, `src/reports/training.controller.ts`, `src/reports/training.dto.ts`, `test/training.e2e-spec.ts`
- Modify: `src/reports/home.service.ts`, `src/reports/reports.module.ts`, `openapi.json`

**Interfaces:**
- Consumes: Task 5; `daily_summary`, `effective_workouts`, `source_status`, `hevy_connections`.
- Produces: `GET /training` → `TrainingDto`, as the spec, section 4. `hevy.failing` uses the rule `HomeService.staleSources` has for Hevy (an error, or no good run in 24 h), written once and used by both. `hevy.connected` is `false` without a saved key.

- [x] **Step 1: Failing e2e tests:**
  - No data → 6 months with `null` counts, `muscles: null`, `hevy: { connected: false, lastRunAt: null, failing: false }`.
  - A month without workouts, after the first day with data → 0.
  - `strength` of the current month equals `indicators.strength.value` of `/home`, with a Hevy workout and a watch strength workout on the same day (Review Focus 2).
  - A merged copy counts once. An orphan copy (`source_name = 'Hevy'`, no Hevy workout) counts in no row.
  - A workout of today changes neither months nor muscles.
  - Muscles: 6 normal sets of a chest exercise in one week, first Hevy workout 3 complete weeks ago → `weeks: 3`, chest 2 per week. A warm-up and a dropset do not count, a failure set does. Six groups always; `other` only above 0.
- [x] **Step 2:** watch them fail. **Step 3:** SQL adds sets by primary and secondary muscles; the rule of Task 5 turns them into groups. **Step 4:** mutation check (always divide by 13), all checks.
- [x] **Step 5: PR** `feat: serve workouts per month and sets per muscle`, tonalli-api#64.

### Task 7 (API): `GET /workouts` [D7, D8, D9]

**Files:**
- Create: `src/reports/workouts.service.ts`, `src/reports/workouts.controller.ts`, `src/reports/workouts.dto.ts`, `test/workouts-list.e2e-spec.ts`
- Modify: `src/common/api-error.ts` (`NOT_FOUND`), `src/reports/reports.module.ts`, `openapi.json`

**Interfaces:**
- Produces: `GET /workouts?after=<uuid>` → `{ items: WorkoutRowDto[], nextAfter: string | null }`. Pages of 20, by `(started_at, id)` descending. `WorkoutsService.list(userId, after?)`.
- A malformed `after` answers `NOT_FOUND` 404, not Nest's own 400, which has no `error` code.

- [x] **Step 1: Failing e2e tests:**
  - No workouts → `{ items: [], nextAfter: null }`.
  - 45 workouts → pages of 20, 20 and 5, none repeated or missing, also with two that start at the same instant. Exactly 20 → `nextAfter: null`.
  - `source`: Hevy alone → `hevy`; with a copy that has `avg_hr` → `hevy_and_watch`; with a copy without it → `hevy`; the rest → `watch`.
  - An orphan copy and a workout deleted in Hevy do not appear. A watch strength workout that overlaps a Hevy one does.
  - `sets` leaves out warm-ups; a Hevy workout without exercises → 0; a watch one → `null`. `activeKcal` of a Hevy workout comes from its copy.
  - A session of today appears; one at 23:30 has that `day` (Review Focus 5).
  - `after` of another user, unknown or malformed → 404 `NOT_FOUND`.
- [x] **Step 2:** watch them fail. **Step 3:** one query with a cursor. **Step 4:** mutation check (order only by `started_at`), all checks.
- [x] **Step 5: PR** `feat: list the workouts`, tonalli-api#65.

### Task 8 (API): `GET /workouts/:id` [D1, D12]

**Files:**
- Modify: `src/reports/workouts.service.ts`, `src/reports/workouts.controller.ts`, `src/reports/workouts.dto.ts`, `openapi.json`
- Create: `test/workout-detail.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 5 (`workingSets`, `bestSet`, `volumeKg`).
- Produces: `GET /workouts/:id` → `WorkoutDetailDto`, as the spec, section 4. `hasDetail` is true only for `exercise_templates.type = 'weight_reps'`.

- [x] **Step 1: Failing e2e tests:** exercises in order of `position`; the same exercise twice in a session → two rows; `volumeKg` of the session is the sum of its exercises, and `null` when all are `null`; an exercise of time → `best.durationS`, `volumeKg: null`, `hasDetail: false`; a watch workout → 200 with `exercises: []`; another user's, deleted, merged, unknown or malformed id → 404 `NOT_FOUND`.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (drop the `user_id` filter), all checks.
- [x] **Step 5: PR** `feat: serve the exercises of a workout`, tonalli-api#66.

### Task 9 (web): Entrenos, months and muscles [D1, D2, D6]

**Files:**
- Create: `src/api/training.ts`, `src/charts/MonthlyCounts.tsx`, `src/components/MuscleSetsCard.tsx`, `src/screens/EntrenosScreen.tsx`, `src/test/training.ts`, tests next to each
- Modify: `src/routes.tsx`, contract files, `vite.config.ts`

**Interfaces:**
- Consumes: `GET /training`.
- Produces: `MonthlyCounts({ months, animate? })`: three rows, one shared scale, each count over its bar, the current month in the full color. Route `/entrenos`, without a link in the navigation yet.

- [x] **Step 1: Failing tests:** one scale for the three rows: 12 is twice as tall as 6, also in another row; 0 has its number and no bar; a `null` month is hatched and says "Sin datos"; all zeros do not divide by zero; muscles as `Progress`, where the full bar is the group with most sets, and its label says the figure; "Otro" only when it comes; `muscles: null` → "Sin series de Hevy en estas semanas"; loading, error and empty states.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots.
- [x] **Step 5: PR** `feat: add workouts per month and sets per muscle`, tonalli-web#25.

### Task 10 (web): the sessions [D7, D8, D9, D11, D12, board]

**Files:**
- Create: `src/api/workouts.ts`, `src/components/SessionsCard.tsx`, `src/components/SessionDetail.tsx`, `src/activity-names.ts`, tests next to each
- Add with the shadcn CLI: `accordion`, `badge`
- Modify: `src/screens/EntrenosScreen.tsx`, `src/components/Navigation.tsx`, `src/dates.ts`, `vite.config.ts`

**Interfaces:**
- Consumes: `GET /workouts`, `GET /workouts/:id`, `useWideScreen`.
- Produces: below `lg`, an `Accordion` that opens the session in place; from `lg`, list and detail side by side. The open session lives in the address (`/entrenos?sesion=<id>`), so coming back from Ejercicio finds it open. On arrival the newest Hevy session is open. `activityName(type: string): string` in Spanish, with "Otro entreno" for unknown types.

- [x] **Step 1: Failing tests:** "Hoy", then the weekday and day, and the month when it is not the current one; a watch row shows minutes and calories, only minutes without calories, and cannot be opened; "Ver más" adds rows, keeps the open one and disappears at the end; if "Ver más" fails, the rows stay and it can be tried again; the detail has its own loading and error; opening B while A loads never shows A inside B; an exercise without `hasDetail` is not a link; a best set of only repetitions or only time reads well; a `sesion` that does not exist does not break the screen; "Entrenos" is a link in the navigation.
- [x] **Step 2:** watch them fail. **Step 3:** implement. If it passes the size limit, split it in two PRs: list, then detail. **Step 4:** checks, screenshots, and by keyboard.
- [x] **Step 5: PR** `feat: add the workout list to entrenos`, tonalli-web#26; the detail, `feat: open a session of entrenos`, tonalli-web#27.

*Until Task 13, an exercise with `hasDetail` is a row without a link.*

### Task 11 (web): "Sincronizar ahora" [D10, board]

**Files:**
- Create: `src/components/SyncHevyButton.tsx`, its test
- Modify: `src/api/settings.ts` or a new `src/api/sync.ts`, `src/components/SessionsCard.tsx`, `src/dates.ts`, `vite.config.ts` (`/sync`)

**Interfaces:**
- Consumes: `POST /sync/hevy` (no change in the API), `hevy` of `GET /training`.
- Produces: `formatAgo(instant: Date, now: Date): string` with `Intl.RelativeTimeFormat` ("hace 20 minutos").

- [x] **Step 1: Failing tests:** disabled, with its text, while it runs; two quick taps send one request; after a good run, `/training` and the first page of `/workouts` load again without a skeleton and without motion; `SYNC_IN_PROGRESS`, `HEVY_UNAVAILABLE` and `INVALID_HEVY_KEY` have their Spanish text, and the last one links to Ajustes; without a key, a link to Ajustes in place of the button; `failing: true` is said in words; the result is announced to screen readers.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots.
- [x] **Step 5: PR** `feat: sync hevy from entrenos`, tonalli-web#28.

  *Changed while building it: the button is `aria-disabled`, not `disabled`, so it keeps the focus.*

---

## Slice 3: Ejercicio

### Task 12 (API): 1RM, records and `GET /exercises/:templateId` [D1, D2, D12]

**Files:**
- Create: `src/rules/one-rep-max.ts` and its spec, `src/reports/exercise.service.ts`, `src/reports/exercise.controller.ts`, `src/reports/exercise.dto.ts`, `test/exercise.e2e-spec.ts`
- Modify: `src/reports/reports.module.ts`, `openapi.json`

**Interfaces:**
- Consumes: Task 5.
- Produces: `epley(weightKg: number, reps: number): number | null`. `GET /exercises/:templateId` → `ExerciseDto`, as the spec, section 4. The range is the 90 days that end today; the records read the whole history.

- [x] **Step 1: Failing tests:**
  - `epley(60, 10)` → 80; `(90, 1)` → 93; `(60, 11)` and `(60, 0)` → `null`.
  - A session whose sets are all over 10 repetitions → `oneRepMaxKg: null`, with `heaviestKg` and `volumeKg`.
  - `isRecord`: 1RM of 70, 75, 75, 74, 80 → no, yes, no, no, yes. A better session from before the 90 days → no record inside them.
  - Records keep the **first** day they were reached. A warm-up is never one.
  - The exercise twice in one session → one session in the list, with both added.
  - No sessions in 90 days → `sessions: []`, with records, and `lastDay` with the day of the last session of the whole history. The empty card says it.
  - A session of today appears; a workout deleted in Hevy does not.
  - Never done by this user, done only by another one, unknown, or not `weight_reps` → 404 `NOT_FOUND`.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation checks (`>=` in the record; records only from the 90 days), all checks.
- [x] **Step 5: PR** `feat: serve the progress of an exercise`, tonalli-api#67.

  *Changed while building it: the exact weight picks the best set within a session, as in `GET /workouts/:id`, and the rounded one compares sessions (spec, section 9).*

### Task 13 (web): Ejercicio, records and progression [D2, D11, D12, board]

**Files:**
- Create: `src/api/exercise.ts`, `src/charts/SessionLines.tsx`, `src/screens/EjercicioScreen.tsx`, `src/muscle-names.ts`, `src/test/exercise.ts`, tests next to each
- Modify: `src/routes.tsx`, `src/components/SessionDetail.tsx` (links), `src/components/Navigation.tsx`, contract files, `vite.config.ts`

**Interfaces:**
- Consumes: `GET /exercises/:templateId`; `lineScale` (Task 3).
- Produces: route `/entrenos/ejercicios/:templateId`. Sessions are evenly spaced, by order, not by date.
- The sidebar marks a section only on its exact address today (`matchPath` in `Navigation.tsx`), so Entrenos needs to stay marked inside Ejercicio too.

- [x] **Step 1: Failing tests:** the three records with their dates, and "Sin datos" when one is `null`; the three figures on one line at 390 px, with the longest label; hollow circles only where `isRecord`; a `null` 1RM breaks its line and not the other one; one session → two dots and no line; no sessions in 90 days → the text of the board, with the records above; a muscle without a Spanish name is left out; 404 → "No encontramos este ejercicio" with the link back; the link back opens the same session; Entrenos is marked in both layouts.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots.
- [x] **Step 5: PR** `feat: add the progress of an exercise`, tonalli-web#29.

### Task 14 (web): tonnage per session

**Files:**
- Create: `src/charts/SessionBars.tsx`, its test
- Modify: `src/screens/EjercicioScreen.tsx`

**Interfaces:**
- Consumes: `countScale` of `bars-geometry.ts`.

- [x] **Step 1: Failing tests:** 1, 12 and 40 sessions fit at 390 px without touching; one session does not make a bar as wide as the card; the last bar has the full color and is the figure of the card; the scale has its own column; a `null` tonnage has no bar; "1 sesión" and "2 sesiones".
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots.
- [x] **Step 5: PR** `feat: add the tonnage per session`, tonalli-web#30.

---

## Task 15: to production, and close M6b

- [x] **Step 1:** bring `main` into `feat/m6b` in both repos. Run all checks and the whole app, web and API together, with a made-up user, with data and without it.

  *Done 2026-12-21. In tonalli-api, `main` only had the documents of #60 on top, so it was not brought in. The joined check found one defect: the session and the exercise showed a different best set. Fixed in tonalli-api#67.*
- [x] **Step 2:** open the PR `feat/m6b` → `main` in tonalli-api. **Itzli merges.** Check the deploy, `/health` 200, and 401 without a session in `/body`, `/training`, `/workouts` and `/exercises/x`.

  *Done 2026-12-21, tonalli-api#68.*
- [x] **Step 3:** then the one of tonalli-web. **Itzli merges.** Open `/cuerpo`, `/entrenos` and an exercise directly by address, and reload.

  *Done 2026-12-21, tonalli-web#31. The three open by direct address in production; reloading is only recorded in the local check.*
- [ ] **Step 4 (Itzli):** the three screens on the iPhone with real data, in both themes; sync from Entrenos after a workout; compare one session and one record with Hevy.

  *Partly done 2026-12-21: Itzli looked at it on his iPhone and said that everything is fine. Not confirmed: both themes, the sync after a workout, and the comparison of a session and a record with Hevy.*
- [x] **Step 5: PR** `docs: close m6b`: the changes of the spec, section 8, the ticks of this plan, the roadmap, and a draft learning note for Itzli to correct.

**PRs:** 15 partial (7 API, 8 web: Task 10 took two), 2 final and 1 of documents.

**M6b closed 2026-12-21**, with the rest of Step 4 still to confirm. Next: M7 (`docs/roadmap.md`).
