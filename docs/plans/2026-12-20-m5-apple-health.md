# M5: Apple Health. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apple Health data in Postgres: day to day from the three Health Auto Export automations, and the history since September 3, 2025 from the Health app's XML export, with Health's copy of each Hevy workout merged into it.

**Architecture:** One pipeline for both entry points: **validate → store raw (own transaction) → map to rows → upsert → merge workouts → update `source_status`** (tech spec, section 9). `POST /ingest/health-auto-export` maps Health Auto Export JSON with pure functions; `POST /ingest/health-history` receives monthly batches already summarized by a local script that streams the XML with `sax` (ADR-0005). The clean tables are written with plain SQL in a `HealthRepository`, as M4 did for workouts. `daily_summary` and `rebuildDays` are **not** in M5: they are M6.

**Tech Stack:** NestJS 11, TypeORM 0.3 (hand-written migrations, plain SQL), Postgres 18, `class-validator`, `sax`, `tsx` for the script, Jest + supertest.

**Spec:** `docs/specs/2026-12-18-tonalli-tech-spec.md` (sections 8.2 to 8.5, 9, 9.1, 9.2, 11), design section 7 (rules 1, 2, 4, 7, 8, 10, 11), ADR-0004, ADR-0005.

## Global Constraints

- Each task is one small PR: one concept, under ~200 hand-written lines. The description explains what, why, the discarded alternative and new concepts with links, and has 2 or 3 comprehension questions. Itzli approves and merges; Claude never merges.
- Everything in the repositories is in English. No `Co-Authored-By` or attribution lines. Conventional Commits.
- **No real health data in the repos, PRs, tests, fixtures or logs.** Fixtures are made up and follow the shapes below. Logs carry only counts, ids and error codes (tech spec, section 11).
- Health Auto Export dates: `yyyy-MM-dd h:mm:ss a Z`, where the space before `am`/`pm` may be U+202F (seen in workouts **and** metrics) or a normal space. Example: `2026-12-12 7:05:00\u202fam -0600`.
- XML dates: `yyyy-MM-dd HH:mm:ss Z`, e.g. `2026-12-11 04:39:03 -0600`.
- Days are cut in `America/Mexico_City` with the existing `toLocalDay` (rule 4). Times stored as `timestamptz`.
- Metrics that get in (anything else is ignored and logged by name):

  | Health Auto Export `name` | XML `type` (HKQuantityTypeIdentifier…) | Table / metric |
  |---|---|---|
  | `step_count` | `StepCount` | `daily_metric_values.steps` (sum) |
  | `active_energy` | `ActiveEnergyBurned` | `active_kcal` (sum) |
  | `basal_energy_burned` | `BasalEnergyBurned` | `basal_kcal` (sum) |
  | `apple_exercise_time` | `AppleExerciseTime` | `exercise_min` (sum) |
  | `resting_heart_rate` | `RestingHeartRate` | `resting_hr` (day average) |
  | `heart_rate_variability` | `HeartRateVariabilitySDNN` | `hrv_sdnn` (day average) |
  | `vo2_max` | `VO2Max` | `vo2max` (day average) |
  | `weight_body_mass` | `BodyMass` | `body_measurements.weight_kg` (each sample) |
  | `body_fat_percentage` | `BodyFatPercentage` | `body_fat_pct` (each sample; HAE sends 0-100, the XML sends 0-1) |
  | `lean_body_mass` | `LeanBodyMass` | `lean_mass_kg` (each sample) |
  | `sleep_analysis` | `HKCategoryTypeIdentifierSleepAnalysis` | `sleep_nights` |

  Not `heart_rate_variability_rmssd`: the spec's metric is SDNN.
- Energy: `kcal` is stored. A `kJ` unit is converted (÷ 4.184); any other unit drops that metric and logs its name and unit.
- Error body `{ "error": "CODE", "message": "English text" }`. Codes used: `INVALID_INGEST_TOKEN` (401), `INVALID_PAYLOAD` (422), `PAYLOAD_TOO_LARGE` (413), new `INGEST_USER_UNRESOLVED` (500).
- Production already holds real data: run `pnpm backup:prod` before the history import (Task 7) and before turning the automations on (Task 8).

## Changes to the tech spec

- **Cutover (open question 4, confirmed by Itzli 2026-12-20):** the XML covers days **up to 2026-12-17**, the day before the export was made; Health Auto Export covers **from 2026-12-18**. The script refuses days after `--until`. Health Auto Export still wins if a day arrives both ways. *Changed 2026-12-21 (#43): the day decides, not the source. Health Auto Export resends its last 7 days, and that replaced history days.*
- **Which user:** the ingestion token is not tied to a user. Ingestion writes for the only row in `users`; if there are zero or several, it answers 500 `INGEST_USER_UNRESOLVED` and stores nothing. A per-user token is left for the day Tonalli has a second user.
- **`sleep_nights` gains `origin`** (`'hae_aggregate' | 'xml_watch'`), so a history night never overwrites a Health Auto Export night, the same rule as `daily_metric_values`.
- **Health workouts from the XML have no Health id.** Their `external_id` is `xml:` + the first 32 hex characters of SHA-256(`activityType|startDate|sourceName`), stable across reruns. The cutover keeps them from overlapping with Health Auto Export's ids.
- **`activity_type`** is normalized: `traditional_strength_training` and `functional_strength_training` become `strength` (Hevy's value); any other type is kept in snake_case (`walking`, `elliptical`, `cardio_dance`, `running`, `stair_climbing`, `cycling`). The XML's `HKWorkoutActivityTypeCardioDance` becomes `cardio_dance`. Health Auto Export's `name` is localized ("Elíptica") and is not used; its `activities[0].activityType` is.
- **Workout merging is one idempotent SQL statement** (`mergeHealthCopies`) that ingestion and the Hevy sync both call: a Health workout with `source_name = 'Hevy'` and `activity_type = 'strength'` points to the non-deleted Hevy workout whose time range overlaps; if none overlaps, `merged_into_id` goes back to null. So a workout deleted in Hevy shows up again as Health's own.
- **The XML file is `exportar.xml`** when the iPhone is in Spanish (`export.xml` in English). The script takes the path as an argument.
- **Watch only in the history (rule 2):** a record counts if its `device` attribute contains `model:Watch`. `sourceName` is localized ("Apple Watch de …") and is not used. *Corrected 2026-12-21:* resting heart rate (always) and VO2max (before 2026-09-20) come without `device`, although only the watch writes them, so a missing device is accepted for those two. The first import had dropped them. The script now prints what it drops.
- **The response** of `POST /ingest/health-auto-export` changes from the stub's `202 { received, metrics, workouts }` to `200 { stored, duplicate }`, as the spec says.

## Review Focus

1. **The same body twice stores nothing new:** a Health Auto Export retry, or the script run twice, answers `duplicate: true` the second time and the clean tables are unchanged. Tested in Tasks 4 and 5.
2. **A history batch never overwrites a day Health Auto Export already sent**, for daily values and sleep, while Health Auto Export always overwrites the history. Tested in Task 2.
3. **A malformed body keeps the raw row:** a 422 still leaves the payload in `raw_payloads` with `error` set, and `source_status.last_error` filled, so it can be fixed and replayed. Tested in Task 4.
4. **Dates with either space before am/pm, and around midnight, land on the right local day:** `11:59:59 pm -0600` and `12:00:00 am -0600` are different days; `12:30:00 am` is 00:30. Tested in Task 3.
5. **Merging survives order:** Health's copy arriving before or after the Hevy workout ends merged either way; a Hevy deletion unmerges it. Tested in Task 2.

---

### Task 1: Confirm the cutover and the three automations

No code.

- [x] **Step 1 (Itzli):** confirm the cutover above. **Confirmed 2026-12-20:** XML up to 2026-12-17, Health Auto Export from 2026-12-18.
- [x] **Step 2 (Itzli, iPhone):** check that the three automations exist (Health Metrics aggregated by day, Health Metrics non-aggregated with weight, body fat and lean mass, Workouts without routes), all JSON, energy in **kcal**, all with the same URL and `Authorization: Bearer` header. Leave them **off** until Task 8.

  *Done 2026-12-20: all three point to `https://api.tonalli.codigo-obsidiana.dev/ingest/health-auto-export`, JSON v2, last 7 days, once a day with a 9:30 reminder (the app must be opened for them to run). The workouts one includes workout metrics grouped by minute: Task 8 checks the payload size against the 5 MB limit. Energy units were checked against the XML for the same days: the earlier sample really was kJ (ratio 4.18), but reports online describe workout exports labeling kcal values as "kJ", so Task 8 compares one day and one workout against the Health app before trusting the unit.*
- [x] **Step 3:** mark open questions 3 (answered in M3: custom header works; no retry on manual exports; automations run only with the iPhone unlocked) and 4 in the tech spec, in Task 8's docs PR.

### Task 2: Health tables, `HealthRepository` and workout merging

*Split in two PRs to keep each one small: 2a, the three tables and `HealthRepository`; 2b, `storeRaw` for every source, `upsertHealthWorkouts` and `mergeHealthCopies`.*

**Files:**
- Create: `src/database/migrations/<timestamp>-create-health-tables.ts`, `src/health-data/health.repository.ts`, `src/health-data/health-data.module.ts`, `test/health-repository.e2e-spec.ts`
- Modify: `src/workouts/workouts.repository.ts` (generalize `storeRaw`, add `upsertHealthWorkouts`, `mergeHealthCopies`), `src/hevy/hevy-sync.service.ts` (call `mergeHealthCopies` after a run that changed workouts)

**Interfaces:**
- Produces (types in `src/health-data/health-rows.ts`):
  - `type Origin = 'hae_aggregate' | 'xml_watch'`
  - `DailyValueRow { day: string; metric: 'steps'|'active_kcal'|'basal_kcal'|'exercise_min'|'resting_hr'|'hrv_sdnn'|'vo2max'; value: number }`
  - `BodyMeasurementRow { metric: 'weight_kg'|'body_fat_pct'|'lean_mass_kg'; measuredAt: Date; value: number; sourceName: string }`
  - `SleepNightRow { wakeDay: string; sleepStart: Date; sleepEnd: Date; asleepMin: number; coreMin: number|null; deepMin: number|null; remMin: number|null; awakeMin: number|null }`
  - `HealthWorkoutRow { externalId: string; activityType: string; sourceName: string; startedAt: Date; endedAt: Date; activeKcal: number|null; avgHr: number|null; maxHr: number|null }`
  - `HealthRows { dailyValues; bodyMeasurements; sleepNights; workouts; ignored: string[] }`
- `HealthRepository.upsertDailyValues(userId, origin, rows, rawId)`, `upsertBodyMeasurements(userId, rows, rawId)`, `upsertSleepNights(userId, origin, rows, rawId)`; all `Promise<void>`, one statement each with `jsonb_to_recordset`, as M4 did.
- `WorkoutsRepository.storeRaw(userId, source: 'hevy'|'health_auto_export'|'health_history', kind, body)` (existing Hevy callers pass `'hevy'`), `upsertHealthWorkouts(userId, rows, rawId)`, `mergeHealthCopies(userId): Promise<number>` (rows changed).

- [x] **Step 1: Write the failing e2e tests** in `test/health-repository.e2e-spec.ts`:
  - `xml_watch` value for a day, then `hae_aggregate` for the same day → value and origin are Health Auto Export's; the reverse order → still Health Auto Export's.
  - the same for `sleep_nights` by `wake_day`.
  - two weigh-ins on the same day at different times → two rows; the same `measuredAt` twice → one row.
  - a Health strength workout from `'Hevy'` overlapping a Hevy workout → `merged_into_id` set, whether the Health row was inserted before or after the Hevy one (`mergeHealthCopies` called after both); mark the Hevy workout deleted and merge again → `merged_into_id` null; a Health `walking` workout overlapping it → never merged.
- [x] **Step 2:** run `pnpm test:e2e -- health-repository` and watch them fail (tables do not exist).
- [x] **Step 3: Migration** with tech spec 8.3's `daily_metric_values`, `body_measurements`, `sleep_nights` plus `origin text NOT NULL CHECK (origin IN ('hae_aggregate','xml_watch'))` on `sleep_nights`. `down` drops them. `renpho_measurements` waits for M8.
- [x] **Step 4: Repository.** "Health Auto Export wins" is one clause: `ON CONFLICT … DO UPDATE SET … WHERE <table>.origin = 'xml_watch' OR EXCLUDED.origin = 'hae_aggregate'`. `mergeHealthCopies`:

  ```sql
  UPDATE workouts h SET merged_into_id = (
    SELECT v.id FROM workouts v
     WHERE v.user_id = h.user_id AND v.origin = 'hevy' AND v.deleted_at IS NULL
       AND tstzrange(v.started_at, v.ended_at) && tstzrange(h.started_at, h.ended_at)
     ORDER BY v.started_at LIMIT 1)
  WHERE h.user_id = $1 AND h.origin = 'apple_health'
    AND h.source_name = 'Hevy' AND h.activity_type = 'strength'
    AND merged_into_id IS DISTINCT FROM (…same subquery…)
  ```
- [x] **Step 5:** e2e tests pass; `pnpm migration:revert && pnpm migration:run` works; full `pnpm test`, lint, typecheck, build.
- [x] **Step 6: Commit and PR** `feat: add health tables and workout merging`.

*Done 2026-12-20 in #34 (tables, repository) and #35 (raw per source, merging). The "Health Auto Export wins" clause of Step 4 was replaced in #43 by the cutover date.*

### Task 3: Health Auto Export JSON → rows (pure)

**Files:**
- Create: `src/health-data/hae-date.ts`, `src/health-data/activity-type.ts`, `src/health-data/hae-mapper.ts`, their `.spec.ts`, `src/health-data/fixtures/hae-*.json` (made up)

**Interfaces:**
- Consumes: the row types from Task 2, `toLocalDay`.
- Produces: `parseHaeDate(text: string): Date` (throws `InvalidHealthPayloadError` on anything else), `normalizeActivityType(raw: string): string` (accepts `traditional_strength_training` and `HKWorkoutActivityTypeTraditionalStrengthTraining`), `toKcal(qty: number, unit: string): number | null`, `mapHaeBody(body: unknown): HealthRows` (throws `InvalidHealthPayloadError` if `data` is missing or a used field has the wrong type).

Shapes, from the real export (structure only):
- Body: `{ data: { metrics?: Metric[], workouts?: Workout[] } }`; other keys such as `medications` are ignored.
- `Metric { name, units, data: Point[] }`, `Point { date, qty, source }`; for `sleep_analysis`, `Point { date, sleepStart, sleepEnd, totalSleep, core, deep, rem, awake, source }` in **hours**. `wakeDay` = the local day of `date`.
- `Workout { id, name, start, end, source: { name }, activities: [{ activityType }], activeEnergyBurned: { qty, units }, avgHeartRate: { qty }, maxHeartRate: { qty } }`; any of the last three may be missing or null.

- [x] **Step 1: Failing tests:** `parseHaeDate` with U+202F and with a normal space; `12:00:00 am` → 00:00, `12:30:00 pm` → 12:30, `11:59:59 pm -0600` and the next `12:00:00 am -0600` give different `toLocalDay`; garbage throws. `toKcal(4184, 'kJ') === 1000`, `toKcal(10, 'kcal') === 10`, `toKcal(1, 'Cal/s') === null`. `mapHaeBody` on fixtures: aggregated body → 7 daily metrics + one sleep night (minutes = hours × 60, rounded); samples body → body measurements; workouts body → one `strength` from `Hevy` and one `cardio_dance`; unknown metric names appear in `ignored`; `{}` throws; `{ data: {} }` → empty rows.
- [x] **Step 2:** `pnpm test -- health-data` fails.
- [x] **Step 3:** implement. `parseHaeDate` normalizes U+202F to a space, then parses with one regex (no date library).
- [x] **Step 4:** tests pass; lint, typecheck.
- [x] **Step 5: Commit and PR** `feat: map health auto export json to rows`.

*Done 2026-12-20 in #36. `toKcal` and `normalizeActivityType` share `hae-units.ts`, and the fixtures are TypeScript.*

### Task 4: `POST /ingest/health-auto-export` stores for real

**Files:**
- Create: `src/health-data/health-ingest.service.ts`, `src/health-data/ingest-user.ts`, `test/ingest-health-auto-export.e2e-spec.ts`
- Modify: `src/ingest/ingest.controller.ts`, `src/ingest/ingest.dto.ts`, `openapi.json`

**Interfaces:**
- Consumes: Tasks 2 and 3.
- Produces: `HealthIngestService.ingest(source: 'health_auto_export'|'health_history', kind: 'aggregated'|'samples'|'workout'|'day_batch', body: unknown, map: (body) => HealthRows): Promise<{ stored: boolean; duplicate: boolean }>`; `resolveIngestUser(db): Promise<string>`; `IngestReceiptDto { stored: boolean; duplicate: boolean }`.

- [x] **Step 1: Failing e2e tests:** valid token + aggregated fixture → 200 `{ stored: true, duplicate: false }` and rows in `daily_metric_values`; same body again → `{ stored: false, duplicate: true }` and no new rows; malformed body (`{ data: { metrics: [{ name: 'step_count', data: 'x' }] } }`) → 422 `INVALID_PAYLOAD`, a `raw_payloads` row with `error`, `source_status('health').last_error` set; two users in `users` → 500 `INGEST_USER_UNRESOLVED`; a Hevy-sourced strength workout ends merged; `source_status('health').last_data_at` updated on success.
- [x] **Step 2:** watch them fail.
- [x] **Step 3:** implement the pipeline. `kind` comes from the body: `workouts` present → `workout`; a body measurement metric present → `samples`; else `aggregated`. Raw is stored first, outside the cleaning transaction; cleaning, merging and `source_status` run in one transaction; on `InvalidHealthPayloadError`, update `raw_payloads.error` and `source_status.last_error`/`last_error_at`, then 422. Log only counts.
- [x] **Step 4:** tests pass; `pnpm openapi:export` and commit `openapi.json`; full checks; `node dist/main` and a `curl` with a made-up body against the compiled API.
- [x] **Step 5: Commit and PR** `feat: store health auto export data`.

*Done 2026-12-20 in #37, without the transaction of Step 3: each upsert can run twice, and a body counts as duplicate only when its raw row has `processed_at`.*

### Task 5: `POST /ingest/health-history`

**Files:**
- Create: `src/health-data/history-batch.dto.ts`, `src/health-data/history-mapper.ts` (+ spec), `test/ingest-health-history.e2e-spec.ts`
- Modify: `src/ingest/ingest.controller.ts`, `src/app.module.ts` (5 MB parser on this route too), `openapi.json`

**Interfaces:**
- Consumes: `HealthIngestService.ingest` (Task 4).
- Produces: `HistoryBatchDto { month: string /* YYYY-MM */; dailyValues: DailyValueRow[]; bodyMeasurements: BodyMeasurementRow[]; sleepNights: SleepNightRow[]; workouts: HealthWorkoutRow[] }` with dates as ISO strings and `class-validator` rules (metric names from the table above, `day`/`wakeDay` inside `month`); `mapHistoryBatch(dto): HealthRows`. The script in Task 6 sends exactly this shape.

- [x] **Step 1: Failing e2e tests:** a batch → 200 and rows with origin `xml_watch`; the same batch again → `duplicate: true`; a day already sent by Health Auto Export keeps its value; a `day` outside `month` → 422; no token → 401.
- [x] **Step 2:** watch them fail.
- [x] **Step 3:** implement; same pipeline, `source = 'health_history'`, `kind = 'day_batch'`.
- [x] **Step 4:** tests pass; `openapi:export`; full checks.
- [x] **Step 5: Commit and PR** `feat: receive health history batches`.

*Done 2026-12-20 in #38. A pure mapper validates the batch instead of `class-validator`, so a bad one is also kept raw. Since #43, a history day before the cutover replaces one from Health Auto Export.*

### Task 6: History script, dry run

**Files:**
- Create: `scripts/health-history/summarize.ts` (pure accumulator), `scripts/health-history/summarize.spec.ts`, `scripts/health-history/fixtures/mini-export.xml` (made up, ~40 lines), `scripts/import-health-history.ts` (CLI), `package.json` script `history:import`
- Modify: `package.json` (add `sax` pinned to 1.6.1 and `@types/sax`, dev only; sax 2.0 dropped `createStream`), Jest config if `scripts/` is not in its roots

**Interfaces:**
- Consumes: `HistoryBatchDto` shape (Task 5), `normalizeActivityType`, `toLocalDay`.
- Produces: `class HistorySummarizer { constructor(opts: { from: string; until: string }); record(attrs): void; workout(attrs, statistics): void; batches(): HistoryBatchDto[] }`; CLI `pnpm history:import <path/to/exportar.xml> --from 2025-09-03 --until 2026-12-17 [--dry-run | --api <url>]`.

Rules the summarizer applies:
- Only `Record` elements whose `type` is in the table and whose `device` contains `model:Watch` (body measurements: any source, they come from the scale).
- Sums and day averages by `toLocalDay(startDate)`; `BodyFatPercentage` × 100.
- **Sleep:** `HKCategoryValueSleepAnalysisAsleep{Core,Deep,REM,Unspecified}` and `…Awake` (`InBed` ignored). Sleep records carry no `device` attribute in the real export; only the watch writes stages (the iPhone writes `InBed`), so the stage is the watch filter. Each sample goes to the night of the local day of its `endDate` if that time is before 18:00, otherwise the next day; per night: `sleepStart` = earliest start, `sleepEnd` = latest end, `asleepMin` = core + deep + rem + unspecified, stage minutes rounded.
- **Workouts:** `activityType`, `startDate`, `endDate`, `sourceName`, `WorkoutStatistics` `ActiveEnergyBurned.sum` (kcal) and `HeartRate.average/maximum`; `external_id` as in "Changes to the tech spec".
- Days outside `[from, until]` are skipped and counted.
- `--dry-run` prints one line per month: days with steps, total steps, average active kcal, weigh-ins, nights, workouts by type. Numbers stay in the terminal, never in the repo.

- [x] **Step 1: Failing tests** over `mini-export.xml`: an iPhone step record is ignored; two watch records on one day sum; a record at `2026-01-31 23:30:00 -0600` lands on January; a sleep sample ending 06:10 goes to that day and one ending 23:50 to the next; `InBed` is ignored; a strength workout from `Hevy` gives `activityType: 'strength'`, the same `externalId` on a second run; a day after `until` is skipped; batches are split by month.
- [x] **Step 2:** watch them fail.
- [x] **Step 3:** implement; the CLI streams with `sax.createStream(true)` and never holds the file.
- [x] **Step 4:** tests pass. **Itzli runs** `pnpm history:import ~/Desktop/muestras-salud/apple_health_export/exportar.xml --from 2025-09-03 --until 2026-12-17 --dry-run` and compares a few months against the manual dashboard (PRD metric: difference ≤ 1%). Note time and memory (`/usr/bin/time -l`) in the PR, not the values.
- [x] **Step 5: Commit and PR** `feat: summarize the health xml export by month`.

*Done 2026-12-20 in #39, with the time, the memory and the comparison with the dashboard in the PR. #44 later accepted resting heart rate and VO2max without a device.*

### Task 7: History import, local then production

**Files:**
- Modify: `scripts/import-health-history.ts` (sending), `docs/runbooks/health-history-import.md` (create)

**Interfaces:**
- Consumes: Tasks 5 and 6. The token comes from `TONALLI_INGEST_TOKEN` in the environment, read with `read -rs` in Itzli's Terminal; never an argument, never printed.

- [x] **Step 1: Failing test:** the sender posts each batch in month order to `<api>/ingest/health-history` with `Authorization: Bearer`, stops at the first non-200 and prints the month and error code (fake `fetch`).
- [x] **Step 2:** implement; no retries (a rerun is safe: upserts and the raw hash).
- [x] **Step 3: Local:** `docker compose up -d --wait db`, migrations, local user, run against `http://localhost:3000`, run it again and check every batch says `duplicate`. Count rows per table; compare months with the dry run.
- [x] **Step 4: Production (Itzli OKs first):** `pnpm backup:prod`, then run against `https://api.tonalli.codigo-obsidiana.dev`. Check counts with `railql-query` (counts only).

  *Done 2026-12-20, after a backup: every month was stored, with no error in `raw_payloads`, and the rows per table matched the local run. The counts were read with `psql` over `railway ssh`, because `railql-query` does not read tables. Imported again on 2026-12-21 after #44.*
- [x] **Step 5:** runbook with the exact commands. **PR** `feat: send health history batches to the api`.

### Task 8: Turn on Health Auto Export in production and close M5

- [x] **Step 1 (Itzli, iPhone):** turn the three automations on; run a manual export of each from 2026-12-18 to today.

  *Done 2026-12-20. One day of active energy and the workouts checked match the Health app, so the kJ conversion is right. The payloads are far below the 5 MB limit.*
- [x] **Step 2:** Railway logs show three ingestions with counts and no errors; `source_status('health')` has `last_data_at` and no `last_error`; the Hevy-sourced strength workouts since 2026-12-18 are merged (count of `apple_health` rows with `source_name = 'Hevy'` and null `merged_into_id` is 0).

  *Done: the three bodies are in `raw_payloads`, processed and without errors, and `source_status` has no error. No Hevy copy is left unmerged; the first real pairs from Health Auto Export arrived on 2026-12-21.*
- [x] **Step 3:** after a day with automations on, an automatic (not manual) run arrived. Note how often iOS ran them.

  *Done 2026-12-21: Itzli confirmed that the run received at 11:48 (Mexico City) was made by the app on its own. The three automations arrived, without errors. One automatic run is confirmed; how regularly iOS runs them over several days is not known.*
- [x] **Step 4: Docs PR** `docs: close m5`: tech spec 8.3, 9.1, 9.2 and open questions 3 and 4 with "Changes to the tech spec" above, roadmap, tick this plan, M5 learning note draft for Itzli to correct. *No log lines or counts: they left the documents in #71.*
