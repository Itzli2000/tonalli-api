# M8: scale metrics, source status, weight limit alert and full deletion. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status:** the design and the boards **B1 to B5** are approved (2026-12-22). **M8 closed on 2026-12-22:** it is live and checked with real data. Where a task says something else than the design, the design wins; the differences are in "What changed while building it", at the end.

**Goal:** close version 1: upload the scale CSV from Ajustes, show body composition and the latest analysis in Cuerpo, add three rows to the Informe, show the state of each source, warn when the weekly weight stays above the limit, and delete all the health data on request.

**Architecture:** The API reads the CSV (design approach A): it stores the text raw, parses it by header name, upserts `renpho_measurements` and rebuilds the days. `rebuildDays` picks the morning value of muscle mass and visceral fat and computes fat mass from Health's weight and body fat (D1, D4), so `/body` and `/report` read the new figures from `daily_summary` with the functions of M7. The state of a source and the alert streak are pure functions in `src/sources/` and `src/rules/`, computed on read. The web only draws, uploads and asks.

**Tech Stack:** as M7: NestJS 11, TypeORM 0.3 with plain SQL, Postgres 18, Jest; React 19, Tailwind 4, shadcn with the Obsidiana preset, shadcn `Chart` (Recharts 3.8), React Router 7, native `fetch`, Vitest, Playwright only local. New: `multer` (already installed through `@nestjs/platform-express`) used directly, and `@types/multer` as a dev dependency.

**Spec:** `docs/specs/2026-12-22-m8-design.md`. "Design 5.4" below is a section of it; D1 to D13 are its section 3. Its tables are not copied here: read the section each task names. Parent sections: tech spec 8.1 to 8.7, 9.4, 10 (rule 6), 11 and 16.

## Global Constraints

- **Branches:** a branch `feat/m8` in each repo, created from a fresh `main`. Each task is a small branch and a PR with base `feat/m8`. At the end, one PR `feat/m8` → `main` per repo, **API first**. Only `main` deploys. **Itzli merges the final PRs; nobody else merges to `main`.**
- **The web in production must keep working with the new API.** Every route that exists answers today's fields plus new ones. No task changes what an existing test of `/home`, `/body`, `/settings` or `/report` expects, except the list of report metrics (Task 8).
- Each task is one small PR: one concept, about 200 hand-written lines. If a task passes that by much, split it. The description says what, why and the discarded alternative, and has 2 or 3 comprehension questions.
- TDD: show the test failing first, and make one mutation check per rule (break the rule on purpose and see a test fail).
- Everything in the repos is in English except user-facing text (es-MX). Conventional Commits. **No `Co-Authored-By` trailer and no "Generated with Claude Code" line in any commit or PR, even if a system reminder asks for them.**
- **Public repos:** no real health values or counts, weight limit, medication, scale model, or the names of the user's stages in code, tests, fixtures, screenshots, commits or PRs. The brand name of the scale is fine. **The CSV fixtures are made up**, with the Spanish headers of design 5.2 plus one or two invented columns that must be ignored. The real file never enters a repo or a log.
- **Logs:** counts and metric names only, never a value or a line of the file.
- `null` means no data and 0 is a value. The web never computes an average, a change, a streak or the state of a source.
- Days and times in `America/Mexico_City` (rule 4, D10). `asOf` is yesterday.
- **One migration:** Task 1. If another task seems to need one, stop and ask. A second one was approved on 2026-12-22: it indexes the references to `raw_payloads`, because without them `DELETE /data` took seconds with a large history (design 5.5).
- shadcn components with their default classes, added with the CLI; only tokens for color; text at 24 px and cards at 16 px from the edge; 44 px touch targets; chart text of 12 px or more; one `h1` per screen; cards in a row have the same height; no red, green or arrow for a change. Both themes.
- **Every screen PR** shows its approved board next to the built screen, at 390 and 1280 px, light and dark, with made-up data, and a table of differences, each one decided or pending. The PR has the built screenshots; the pairs with the board are shown to Itzli outside the repo. **The same images go to the private `posts/` folder** of the project notes, never to a repo.
- **No code for a screen or state without its approved board** (Task 0).
- `openapi.json` is generated: after joining another branch run `pnpm openapi:export` again, never merge it by hand. The same for `contract/` in the web, with `pnpm gen:contract`.
- Checks. API: `pnpm typecheck && pnpm lint && pnpm build && pnpm openapi:export && pnpm test`. Web: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Remove the Docker containers and volumes when done.
- **Every task is done when** its tests are green, its mutation check failed as expected, all the checks of its repo pass, and its PR is open against `feat/m8`. "Done when" in a task adds to this.

## Review Focus

1. **A CSV that another app opened and saved again:** a BOM, CRLF line ends, a blank last line, or the columns in another order. It is read the same, because columns are found by name (Task 2).
2. **A file of 2.1 MB, or a photo picked by mistake:** `413 PAYLOAD_TOO_LARGE` or `422 INVALID_PAYLOAD` in the API's own error shape, never Nest's body and never a 500; Ajustes says it in words (Tasks 3, 11).
3. **A weigh-in at 23:30 local, or at 11:59:59 and 12:00:00:** the first belongs to its local day although it is the next day in UTC; rule 1 keeps 11:59:59 and leaves 12:00:00 out (Tasks 1, 2).
4. **Two quick taps on "Subir CSV" or on "Borrar todo":** one request (Tasks 11, 13).
5. **The alert closed on Sunday at 23:00:** it stays closed until Monday in Mexico City, not until Monday in UTC (Task 14).

## Order

| Group | Tasks | Can start | Boards |
|---|---|---|---|
| Before any code | 0 | Now | — |
| API: the scale data | 1 to 3 | After the branches of Task 0 | No |
| API: screens and deletion | 4 to 9 | 4 at once; 5 to 9 after 1 | No |
| Web: contract and Ajustes | 10 to 13 | 10 after Tasks 1 to 9; then 11, 12 and 13 at once | B3, B4 |
| Web: Inicio, Cuerpo, Informe | 14 to 18 | After 10 | B1, B2, B5; 17 and 18 need none |
| Close | 19, 20 | Last | — |

**At the same time, without touching the same hand-written files:**

- Tasks 1, 2 and 4. Task 3 follows 1 and 2.
- After Task 1: 5, 6, 8 and 9 at once. Task 7 follows 6 (same service and DTO). Tasks 3, 4 and 9 meet in `api-error.ts` or `app.module.ts`: one line each.
- After Task 10: 11, 12, 13, 14, 15, 17 and 18 at once. Task 16 follows 15 (same screen). Tasks 11 and 13 meet in `AjustesScreen.tsx`: one line each.

Two API tasks at once always meet in `openapi.json`.

---

## Task 0 (before any code): plan, branches, boards

- [x] **Step 1 (Itzli):** merge the PR of `docs/m8-design`, which has the design and this plan. Then create `feat/m8` from a fresh `main` in both repos.
- [x] **Step 2:** draw these boards in the canvas, with made-up data, in both themes, at 390 and 1280 px. They follow the approved style of Horizonte 2 and M7:

  | Board | What it draws | Blocks |
  |---|---|---|
  | **B1** | Cuerpo, card "Composición": two weekly lines in kg, its headline with the change of each, the stage bands and "Comparar"; also with muscle only in the last part of the period, and before any upload (the hint with its link) | 15 |
  | **B2** | Cuerpo, card "Último análisis": the 7 metrics with value and change, the line "Último pesaje: … · Subido hace …"; also with one upload and no change, and after 45 days ("Sube un CSV nuevo") | 16 |
  | **B3** | Ajustes, card "Fuentes": Health, Hevy and the scale in each state (al día, atrasada, con error, sin datos todavía), the "Subir CSV" button while uploading, the summary in words and an error under the scale row; the field "Semanas para la alerta" next to the weight limit | 11, 12 |
  | **B4** | Ajustes, "Borrar datos de salud": the button and the dialog, with the button disabled and enabled | 13 |
  | **B5** | Inicio: the alert banner at the top, with and without the mark of a source behind, at 320 px too | 14 |

- [x] **Step 3 (Itzli):** approve them. Each board blocks only its tasks; **Tasks 1 to 10, 17 and 18 need no board.** If he changes one, write the change in the design before its task. The words of the states in B3 (for example "Al día", "Atrasada", "Con error") are decided here.

**Done when:** each board has its date of approval written here.

| Board | Approved |
|---|---|
| B1 | 2026-12-22 |
| B2 | 2026-12-22 |
| B3 | 2026-12-22 |
| B4 | 2026-12-22 |
| B5 | 2026-12-22 |

What they fix is written in design 6 and 8. Where a later task says otherwise, the design wins.

---

## Slice 1 (API): the scale data

### Task 1 (API): one migration, and the three new columns filled by the rebuild

**Files:**
- Create: `src/database/migrations/<timestamp>-add-scale-and-alert.ts`
- Modify: `src/daily/daily.repository.ts`, `test/daily-rebuild.e2e-spec.ts`, `docs/specs/2026-12-18-tonalli-tech-spec.md` (8.1, 8.3: the columns of `daily_summary`, "Not created yet" goes away)

**Interfaces:**
- Produces the tables of design 5.5: `renpho_measurements` exactly as tech spec 8.3; `user_settings.alert_weeks int NOT NULL DEFAULT 3 CHECK (alert_weeks BETWEEN 2 AND 8)`; `daily_summary.muscle_mass_kg numeric(5,2)`, `fat_mass_kg numeric(5,2)`, `visceral_fat numeric(4,1)`. `down()` drops the three columns, the setting and the table.
- `INSERT_DAYS` adds a block `scale` with rule 1 over `renpho_measurements`, by the local day of `measured_at` (the table has no `local_day`): the first `muscle_mass_kg` and `visceral_fat` before 12:00. `fat_mass_kg = round(weight_kg × body_fat_pct / 100, 2)` from the `body` block (D1); `null` if either is missing.
- `rebuildAll`'s first-day query adds `renpho_measurements` (design 5.4, step 4).

- [x] **Step 1: Failing e2e tests** in `test/daily-rebuild.e2e-spec.ts`, made-up values:
  - Two scale weigh-ins on one day, at 06:00 and 19:00 local → the morning one in `muscle_mass_kg` and `visceral_fat`.
  - One at 11:59:59 and one at 12:00:00 only → the first; only one at 12:00:00 → `null` (Review Focus 3).
  - One at 23:30 local, stored as the next day in UTC → its local day (Review Focus 3).
  - Weight 90 and body fat 25 on the same morning → `fat_mass_kg` 22.5; weight without body fat → `null`.
  - A user whose only data is a scale weigh-in → the rebuild starts on that day.
  - The other columns of an existing day do not change.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (take the last weigh-in of the morning), the migration down and up, all checks.
- [x] **Step 5: PR** `feat: add the scale table and its daily columns`.

### Task 2 (API): read the CSV, by header name

**Files:**
- Create: `src/renpho/renpho-csv.ts`, `src/renpho/renpho-csv.spec.ts`, `test/fixtures/renpho-csv.ts`
- Modify: `src/common/local-day.ts`, `src/common/local-day.spec.ts`

**Interfaces:**
- Produces, in `local-day.ts`: `fromMexicoCityLocal(day: string, time: string): Date`, the instant of a local date and time (rule 4, D10). Use the offset that `Intl` gives for that day, not a fixed −6.
- Produces, in `renpho-csv.ts`:

  ```ts
  export const RENPHO_METRICS = ['visceral_fat', 'body_water_pct', 'muscle_mass_kg', 'bone_mass_kg',
                                 'protein_pct', 'bmr_kcal', 'metabolic_age'] as const;   // D3, this order everywhere
  export type RenphoMetric = (typeof RENPHO_METRICS)[number];
  export const RENPHO_HEADERS: Record<RenphoMetric, string>;   // design 5.2, verbatim
  export const SANE_RANGES: Record<RenphoMetric, { min: number; max: number }>;
  export interface RenphoWeighIn { measuredAt: Date; values: Partial<Record<RenphoMetric, number>> }
  export interface ParsedRenphoCsv { rowsRead: number; rowsSkipped: number; repeatedRows: number; weighIns: RenphoWeighIn[] }
  export class InvalidRenphoCsvError extends Error { constructor(message: string, readonly missingHeaders: string[]) }
  export function parseRenphoCsv(text: string): ParsedRenphoCsv;
  ```

- `SANE_RANGES`: muscle mass 10 to 150 kg (design 5.3); visceral fat 1 to 59; water 20 to 80 %; bone 0.5 to 10 kg; protein 5 to 40 %; BMR 500 to 5000 kcal; metabolic age 10 to 100. Both ends included. These are a call of this plan, open to correction.
- `rowsRead` counts the data rows; a blank line is not a row. A row is skipped when its date or time is bad **or when none of the 7 values is usable**, so every row read is skipped, stored or a duplicate (the example of design 5.4 adds up). Rows with the same instant become one weigh-in: the first usable value of each metric wins, and each extra row counts in `repeatedRows`.
- A missing `Fecha`, `Hora` or any of the 7 headers → `InvalidRenphoCsvError` with all the missing ones. A leading BOM and CRLF are accepted.

- [x] **Step 1: Failing tests**, with `test/fixtures/renpho-csv.ts` building made-up files (`renphoCsv(rows, { headers?, lineEnd?, bom? })`):
  - Every header of design 5.2 maps to its metric; the invented columns and weight and body fat are ignored (rule 9).
  - The same rows with the columns in another order → the same result. With BOM, CRLF and a blank last line → the same result (Review Focus 1).
  - `--`, empty and `abc` in one metric → that metric is missing and the others stay. A value one step outside each range → missing; each end → kept.
  - `2026.02.30`, `25:00:00` and a missing time → skipped and counted. A row with all 7 at `--` → skipped.
  - Two rows with the same date and time → one weigh-in and `repeatedRows: 1`.
  - Missing `Hora` and `Masa ósea(kg)` → the error names both.
  - `fromMexicoCityLocal('2026-03-10', '23:30:00')` → `2026-03-11T05:30:00Z`; a date of 2022 before the end of daylight saving time → offset −5.
- [x] **Step 2:** watch them fail. **Step 3:** implement, with no CSV library: the format is plain (design 5.1); quoted fields are read if they come. **Step 4:** mutation check (find a column by its position), all checks, 100% branches in `renpho-csv.ts`.
- [x] **Step 5: PR** `feat: read the scale csv by header name`.

### Task 3 (API): `POST /renpho/csv`

**Files:**
- Create: `src/renpho/renpho.module.ts`, `src/renpho/renpho.controller.ts`, `src/renpho/renpho-ingest.service.ts`, `src/renpho/renpho.repository.ts`, `src/renpho/renpho.dto.ts`, `src/renpho/csv-upload.interceptor.ts`, `test/renpho-upload.e2e-spec.ts`
- Modify: `src/workouts/workouts.repository.ts`, `src/common/api-error.ts`, `src/common/api-exception.filter.ts`, `src/app.module.ts`, `package.json` (`@types/multer`), `openapi.json`, `docs/specs/2026-12-18-tonalli-tech-spec.md` (9.4, 11.1: the route is `POST /renpho/csv`, the response of design 5.4)

**Interfaces:**
- Consumes: Tasks 1 and 2; `DailyRefreshService.refresh`.
- Produces:
  - `WorkoutsRepository.storeRawText(userId: string, source: 'renpho_csv', kind: 'csv', text: string): Promise<{ id: string; duplicate: boolean }>`, the hash over the text, in `body_text`. `RawSource` gains `'renpho_csv'` and `RawKind` gains `'csv'`.
  - `RenphoRepository.existingInstants(tx: EntityManager, userId: string, instants: Date[]): Promise<Set<string>>` (ISO strings) and `upsert(tx, userId, weighIns: RenphoWeighIn[], rawId: string): Promise<void>`, `ON CONFLICT (user_id, measured_at, metric) DO UPDATE` the value and the raw id.
  - `RenphoIngestService.upload(userId: string, file: Buffer): Promise<RenphoUploadDto>`, the flow of design 5.4 and D11, D13.
  - `RenphoUploadDto { rowsRead; rowsSkipped; stored; duplicate; from: string | null; to: string | null; duplicateFile: boolean }`. `duplicate` is the weigh-ins already stored plus `repeatedRows`. `from` and `to` are the local days of the first and the last weigh-in that was stored or a duplicate. A `duplicateFile` answer has every count at 0 and both dates `null`.
  - `CsvUploadInterceptor`: runs `multer({ storage: memoryStorage(), limits: { fileSize: 2 MB, files: 1 } }).single('file')` itself and turns `LIMIT_FILE_SIZE` into `ApiError('PAYLOAD_TOO_LARGE', 413)` and any other multer error into `ApiError('INVALID_PAYLOAD', 422)`. Nest's `FileInterceptor` is not used: its errors do not have the API's shape.
  - `ApiError` takes a fifth, optional argument `details?: string[]`; `ApiErrorDto.details?: string[]`, "only with INVALID_PAYLOAD of the scale CSV: the missing headers". The filter sends it.
- **Not text:** a file that is not valid UTF-8 (`TextDecoder('utf-8', { fatal: true })`) or has a NUL character → 422 and nothing stored, because `body_text` cannot keep it. Any other 422 keeps the raw row with its error (D13).
- Status: success → `source_status` of `renpho` with `last_data_at = now()` and `last_error = NULL`; a failure → `last_error = 'INVALID_PAYLOAD'` (or `'INTERNAL'`) and `last_error_at = now()`.
- The rows go in one transaction with `processed_at` and the status. The rebuild runs after the commit with `refresh(userId, { changed: true })`, as every ingestion does; it never throws, and a failed rebuild is recovered by the next one.

- [x] **Step 1: Failing e2e tests** with made-up files:
  - Upload → 200 with the counts and dates of the fixture; `renpho_measurements` has its values; `daily_summary` has the new columns.
  - The same file again → `duplicateFile: true`, nothing new.
  - A newer file that overlaps → the known weigh-ins in `duplicate`, the new ones in `stored`.
  - A file without `Fecha` → 422 with `details: ['Fecha']`, no measurement, the raw row has its error, `source_status.last_error` is set. That same file fixed is a different file; the same failed file again is read again, not `duplicateFile` (D13).
  - 2 MB + 1 byte → 413 `PAYLOAD_TOO_LARGE` in the API's shape; bytes that are not UTF-8 → 422 (Review Focus 2). No file, two files, another field name → 422.
  - A good upload after a failed one clears `last_error`.
  - No session → 401. Wrong `Origin` → 403. Another user never sees the rows.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (count a weigh-in once per value, not once per instant), all checks.
- [x] **Step 5: PR** `feat: upload the scale csv`. If it passes the size limit, split it: the interceptor and the errors, then the route.

---

## Slice 2 (API): screens and deletion

### Task 4 (API): the state of each source

**Files:**
- Create: `src/sources/source-state.ts`, `src/sources/source-state.spec.ts`, `src/sources/sources.module.ts`, `src/sources/sources.controller.ts`, `src/sources/sources.service.ts`, `src/sources/sources.dto.ts`, `test/sources.e2e-spec.ts`
- Modify: `src/reports/home.service.ts`, `src/reports/home.dto.ts` (the description of `staleSources`), `src/app.module.ts`, `openapi.json`

**Interfaces:**
- Produces, in `source-state.ts`:

  ```ts
  export type SourceName = 'health' | 'hevy' | 'renpho';
  export type SourceState = 'ok' | 'behind' | 'error' | 'never';
  export interface SourceRow { source: SourceName; lastDataAt: Date | null; lastRunAt: Date | null; lastError: string | null; lastErrorAt: Date | null }
  export const BEHIND_AFTER_MS: Record<SourceName, number>;   // 36 h, 24 h, 45 days (tech spec 8.5, PRD)
  export function sourceState(row: SourceRow | null, now: Date): SourceState;
  export function isStaleOnHome(row: SourceRow, now: Date): boolean;
  ```

- `sourceState`: no row, or all four fields `null` → `never`; `lastError` → `error`; Health and the scale are judged by `lastDataAt` (D6), Hevy by `lastRunAt`; `null` or older than its limit → `behind`.
- `isStaleOnHome` is exactly today's rule of `HomeService.staleSources`: Health with `lastDataAt` older than 36 h, Hevy with an error or no run in 24 h, never the scale (D7). `/home` keeps its answer; `HEVY_FAILING` stays for `/training`.
- `GET /sources` → `SourceDto[]`, always the three, in the order health, hevy, renpho: `{ source, lastDataAt, lastRunAt, lastErrorAt, state, lastMeasuredAt? }`. `lastMeasuredAt` only in the scale: its latest `measured_at`, `null` without any.

- [x] **Step 1: Failing tests:** each source exactly at its limit and one minute past it; an error newer and older than the last data (both `error`: success clears it); every field `null` → `never`; `isStaleOnHome` never takes the scale. E2E: a user without rows → three `never`; the scale with an upload of 46 days ago → `behind` with `lastMeasuredAt`; another user's rows never; no session → 401. Every test of `/home` passes unchanged.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (judge Hevy by `lastDataAt`), all checks, 100% branches in `source-state.ts`.
- [x] **Step 5: PR** `feat: serve the state of each source`.

### Task 5 (API): the weight limit alert, and its weeks in the settings

**Files:**
- Create: `src/rules/weight-alert.ts`, `src/rules/weight-alert.spec.ts`
- Modify: `src/settings/user-settings.ts`, `src/settings/user-settings.repository.ts`, `src/settings/settings.dto.ts`, `src/reports/home.service.ts`, `src/reports/home.dto.ts`, `test/settings.e2e-spec.ts`, `test/home.e2e-spec.ts`, `openapi.json`, `docs/specs/2026-12-18-tonalli-prd-v1.md` (the alert can be closed and comes back the next week, decision 9)

**Interfaces:**
- Consumes: Task 1 (`alert_weeks`); `weeklyAverages`, `round`, `lastSunday`.
- Produces: `UserSettings.alertWeeks: number`, an integer from 2 to 8, 3 by default, also in `DEFAULTS`, `RULES`, both SQL statements and `UserSettingsDto`.
- Produces, in `weight-alert.ts`: `interface WeightAlert { weeksAbove: number; limitKg: number; since: string }` and `weightAlert(days: DayValue[], limitKg: number | null, alertWeeks: number, asOf: string): WeightAlert | null` (rule 6).
  - Complete Monday-to-Sunday weeks up to `lastSunday(asOf)`. A week counts with 1 weigh-in or more; its average is rounded to one decimal, the figure Cuerpo shows. It is above when that figure is greater than the limit; equal is not above.
  - From the latest week with weigh-ins backwards, weeks without weigh-ins are skipped and the first week at or under the limit ends the streak. With a streak of `alertWeeks` or more → `weeksAbove` is the streak and `since` the Monday of its first week. `null` without a limit.
- `HomeService.home` reads the weight of every day up to `asOf` for the alert, in its own query: the streak may be longer than the 17 weeks it reads today.

- [x] **Step 1: Failing tests:** 3 weeks above → alert, `since` on the Monday of the first; 2 → `null`; above, empty, above, above → 3 (the empty week neither counts nor breaks); above, below, above, above → `null` with 3 weeks needed; a week of 80.04 with limit 80.0 → not above, 80.06 → above; the current week, incomplete, never counts; `alertWeeks` 2 and 8; no limit → `null`. Settings: `alertWeeks` 1, 9, 2.5 and `"3"` → 422; 2 and 8 → 200; missing → unchanged; `GET` without a saved row → 3. `/home`: `weightAlert` with the made-up streak; every other test passes unchanged.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (an empty week breaks the streak), all checks, 100% branches in `weight-alert.ts`.
- [x] **Step 5: PR** `feat: warn when the weekly weight stays above the limit`.

### Task 6 (API): body composition in `/body`

**Files:**
- Modify: `src/rules/comparison.ts`, `src/rules/comparison.spec.ts`, `src/reports/first-day.ts`, `src/reports/body.service.ts`, `src/reports/body.dto.ts`, `test/body.e2e-spec.ts`, `test/first-day.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Consumes: Task 1.
- Produces: `DAY_METRICS` gains `muscleMass`, `fatMass` and `visceralFat`, each `{ decimals: 1, minDays: 1 }` (D5).
- Produces: `BodyDto.composition: CompositionDto`, `{ fatMass: CompositionMetricDto; muscleMass: CompositionMetricDto }`. Each is what the body fat card has: `latest`, `average`, `series`, `context`, `change` (the same `BodyFatChangeDto`) and `comparison`, built with the same private functions of `body.service.ts`. Series gaps say "Sin pesajes" for fat mass and "Sin datos de la báscula" for muscle mass.
- `BodyDto.comparison` keeps comparing only weight and body fat, so its ranges do not move.
- `firstDay(…, 'body')` also counts a day with `muscle_mass_kg`.

- [x] **Step 1: Failing tests:** the new entries of `DAY_METRICS`. E2E: a made-up history where muscle mass starts in the middle of `all` → its series is `null` before and has values after, and fat mass covers the whole period; with `compare=previous`, both comparisons, and `comparison` the same as without composition; a user without scale data → `muscleMass` with every figure `null`; every existing test passes unchanged.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (`minDays: 4` for muscle mass), all checks.
- [x] **Step 5: PR** `feat: add body composition to body`.

### Task 7 (API): "Último análisis" in `/body`

**Files:**
- Create: `src/rules/scale-latest.ts`, `src/rules/scale-latest.spec.ts`, `src/reports/scale-latest.ts`
- Modify: `src/reports/body.service.ts`, `src/reports/body.dto.ts`, `test/body.e2e-spec.ts`, `openapi.json`, `docs/specs/2026-12-18-tonalli-prd-v1.md` (the change of D12)

**Interfaces:**
- Consumes: Tasks 1, 2 (`RENPHO_METRICS`) and 6.
- Produces, in `src/rules/scale-latest.ts`: `latestWithChange(days: DayValue[], decimals: 0 | 1): { value: number | null; day: string | null; change: number | null; previousDay: string | null }` (D12). The latest day with a value; against it, the day with a value closest to 30 days before, **only between 15 and 45 days before**, the earlier one on a tie; `change` with `changeOf`. Without such a day, `change` and `previousDay` are `null`. The window is a call of this plan, open to correction: without it, a second weigh-in 2 days before would pass as "about 30 days".
- Produces, in `src/reports/scale-latest.ts`: `scaleLatest(db: DataSource, userId: string, asOf: string): Promise<ScaleLatestDto | null>`. It reads the morning value of each metric per local day from `renpho_measurements` (rule 1, the same condition as `rebuildDays`) up to `asOf`, and `source_status.last_data_at` of the scale.
- `BodyDto.scaleLatest: ScaleLatestDto | null`, `null` without any scale row: `{ uploadedAt: Date | null; lastMeasuredAt: Date; metrics: ScaleMetricDto[] }`, the 7 in the order of `RENPHO_METRICS`, each `{ key, value, day, change, previousDay }`. Decimals: 0 for BMR and metabolic age, 1 for the rest. It does not depend on the period.

- [x] **Step 1: Failing tests:** 30 days before exists → it; 28 and 33 → 28; 29 and 31 → 29; only 10 days before → no change; equal figures → 0, never −0. E2E: an evening weigh-in after the morning one does not become the latest; a metric with `--` in the last file keeps its own latest day; the same in every period; `null` before any upload.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (the latest of any hour, not of the morning), all checks.
- [x] **Step 5: PR** `feat: add the latest scale analysis to body`.

### Task 8 (API): three rows in the report

**Files:**
- Modify: `src/reports/report.service.ts`, `src/reports/report.dto.ts`, `test/report.e2e-spec.ts`, `openapi.json`

**Interfaces:**
- Consumes: Tasks 1 and 6 (`DAY_METRICS`).
- Produces: `REPORT_METRICS` gains `muscleMass`, `fatMass` and `visceralFat`, right after `bodyFat`: 13 metrics. The query reads the three columns. The old web ignores keys it does not know (`ReportTable` walks its own groups).

- [x] **Step 1: Failing e2e tests:** the 13 keys in order, also without data; **in every period and between two stages, a made-up history gives the three figures computed by hand in the test** (design 9), and the muscle row equals `/body` with `compare=previous`; without scale data in a range → `no_data_to_compare` for muscle mass and visceral fat while fat mass compares.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (fat mass from the evening weigh-in), all checks.
- [x] **Step 5: PR** `feat: add muscle, fat mass and visceral fat to the report`.

### Task 9 (API): `DELETE /data`

**Files:**
- Create: `src/data/data.module.ts`, `src/data/data.controller.ts`, `src/data/data-deletion.service.ts`, `src/data/confirmation.ts`, `src/data/confirmation.spec.ts`, `test/data-deletion.e2e-spec.ts`
- Modify: `src/common/api-error.ts` (`CONFIRMATION_REQUIRED`), `src/app.module.ts`, `openapi.json`, `docs/specs/2026-12-18-tonalli-tech-spec.md` (8.7: what is kept, the Hevy connection and the history imports; 11.4)

**Interfaces:**
- Consumes: Task 1.
- Produces: `parseConfirmation(body: unknown): void`, which throws `ApiError('CONFIRMATION_REQUIRED', 400)` unless the body is exactly `{ "confirm": "BORRAR TODO" }` (D9). `DataDeletionService.deleteAll(userId: string): Promise<void>`. `DELETE /data` → 204.
- One transaction that first takes the lock of the rebuild (`pg_advisory_xact_lock(hashtext('daily-rebuild:' || user_id))`), so a rebuild running at the same time cannot write old days back. Then it deletes the user's rows in the tables of design 7, clean ones before `raw_payloads`. It keeps `users`, `user_sessions`, `user_settings`, `stages`, `hevy_connections` and `exercise_templates`.

- [x] **Step 1: Failing tests:** `parseConfirmation` with `borrar todo`, `BORRAR TODO ` with a space, an extra field, no body and an array → 400. E2E: with rows in every table, for this user and another one → after the call, none of this user's rows in the eight tables of design 7 (workout exercises and sets go with their workouts), and every row of the other user and every kept table as before; the session still works; a rebuild right after writes no day; the call twice → 204 both times. Wrong confirmation → 400 and nothing deleted. No session → 401. Wrong `Origin` → 403.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** mutation check (forget `raw_payloads`), all checks.
- [x] **Step 5: PR** `feat: delete all the health data of the user`.

---

## Slice 3 (web): contract and Ajustes

### Task 10 (web): the new contract and its calls

**Files:**
- Create: `src/api/sources.ts`, `src/api/renpho.ts`, `src/api/data.ts`, tests next to them, `src/test/sources.ts`
- Modify: `contract/openapi.json`, `src/api/contract.d.ts`, `vite.config.ts` (`/sources`, `/renpho`, `/data`), `src/api/http.ts`, `src/api/http.test.ts`, `src/test/body.ts`, `src/test/home.ts`, `src/test/report.ts`

**Interfaces:**
- Consumes: the API of Tasks 1 to 9 in `feat/m8`: `cp ../tonalli-api/openapi.json contract/ && pnpm gen:contract`.
- Produces: `getSources(baseUrl = apiUrl): Promise<Source[]>`; `uploadRenphoCsv(file: File, baseUrl = apiUrl): Promise<RenphoUpload>`, a `FormData` with the field `file` and no `Content-Type` of its own; `deleteHealthData(baseUrl = apiUrl): Promise<void>`, which sends `{ confirm: 'BORRAR TODO' }` with `Content-Type: application/json` and accepts a 204. `ApiCallError` gains `details?: string[]`, filled only when it comes.
- The made-up fixtures of `src/test/` gain `composition`, `scaleLatest`, `weightAlert` and the three report rows, with invented values.

- [x] **Step 1: Failing tests:** the upload sends `POST /renpho/csv` with the file under `file`; a 413 and a 422 with `details` become `ApiCallError` with their code and details; the deletion sends the exact confirmation and resolves on 204; `getSources` keeps the order of the API.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks, with `pnpm verify:contract`.
- [x] **Step 5: PR** `feat: read the sources, upload and delete routes`.

### Task 11 (web): "Fuentes" in Ajustes, with "Subir CSV"

**Needs** board B3.

**Files:**
- Create: `src/components/SourcesSettings.tsx`, `src/source-names.ts`, `src/upload-summary.ts`, tests next to each
- Modify: `src/screens/AjustesScreen.tsx`, `src/screens/AjustesScreen.test.tsx`

**Interfaces:**
- Consumes: `getSources`, `uploadRenphoCsv`, `formatAgo`.
- Produces: `SOURCE_NAMES` ("Salud", "Hevy", "Báscula") and the words of each state, as B3; `uploadSummary(result: RenphoUpload): string`. The text of design 5.4: "600 pesajes nuevos, 38 ya estaban. Del 10 mar 2025 al 15 ene 2026."; "1 pesaje nuevo" and "1 ya estaba" in singular; a duplicate file → "Este archivo ya estaba subido."; with `rowsSkipped` it adds "2 filas no se pudieron leer.".
- Errors in words: `PAYLOAD_TOO_LARGE` → "El archivo pesa más de 2 MB."; `INVALID_PAYLOAD` with `details` → "Al archivo le faltan columnas: …"; without them → "No reconocemos el archivo. Exporta el CSV de la báscula en español."; anything else → "No se pudo subir. Intenta de nuevo.".
- The input accepts `.csv,text/csv`. After a good upload the card loads the sources again.

- [x] **Step 1: Failing tests:** the three rows with their date ("hace 2 h") and state; "Sin datos todavía" for `never`; loading and error with "Reintentar"; uploading shows a spinner on the button and the rest of Ajustes stays usable; **two quick taps send one upload** (Review Focus 4); the summary in its forms; each error under the scale row (Review Focus 2); choosing the same file again uploads it again; the card goes where B3 puts it, and `HealthStatus` stays.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots against B3.
- [x] **Step 5: PR** `feat: show the sources and upload the scale csv`.

### Task 12 (web): "Semanas para la alerta"

**Needs** board B3.

**Files:**
- Modify: `src/components/GoalsSettings.tsx`, `src/components/GoalsSettings.test.tsx`

**Interfaces:**
- Consumes: `UserSettings.alertWeeks`.
- Produces: a field `alertWeeks` in `FIELDS`, label "Semanas para la alerta", `inputMode: 'numeric'`, next to the weight limit.

- [x] **Step 1: Failing tests:** it shows the saved value; 1, 9 and 2.5 are refused before sending, with the message of a value out of range; 2 and 8 are saved with the other goals; only the fields that changed are sent.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots against B3, at 320 px too.
- [x] **Step 5: PR** `feat: choose the weeks of the weight alert`.

### Task 13 (web): "Borrar datos de salud"

**Needs** board B4.

**Files:**
- Create: `src/components/DeleteDataSettings.tsx`, its test
- Modify: `src/screens/AjustesScreen.tsx`

**Interfaces:**
- Consumes: `deleteHealthData`; shadcn `alert-dialog`, `input`, `label`.
- Produces: `DeleteDataSettings({ onDeleted }: { onDeleted?: () => void })`. The dialog lists what is deleted and what is kept (design 7), says that the history imports come back only by running them again by hand (decision 10), that Health Auto Export keeps sending and Hevy brings its history back unless it is disconnected first (design 10), and has the field "Escribe BORRAR TODO para confirmar".

- [x] **Step 1: Failing tests:** the button is disabled until the text is exactly `BORRAR TODO`, and with `borrar todo`; the focus starts on "Cancelar"; **two quick taps send one request** (Review Focus 4); while it runs, neither button works; done → the dialog closes, a line says that the data was deleted, and `onDeleted` reloads the sources; an error keeps the dialog open with the text written and says it in words.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks, by keyboard, and screenshots against B4.
- [x] **Step 5: PR** `feat: delete all the health data from ajustes`.

---

## Slice 4 (web): Inicio, Cuerpo and Informe

### Task 14 (web): the alert in Inicio

**Needs** board B5.

**Files:**
- Create: `src/components/WeightAlertBanner.tsx`, `src/weight-alert-closed.ts`, tests next to each
- Modify: `src/screens/InicioScreen.tsx`, `src/screens/InicioScreen.test.tsx`

**Interfaces:**
- Consumes: `Home['weightAlert']`, `weekStart`, `inMexicoCity`.
- Produces: `isAlertClosed(now: Date, storage?: Storage): boolean` and `closeAlert(now: Date, storage?: Storage): void`, under the key `tonalli:weight-alert-closed`, whose value is the Monday of the current week in Mexico City (D8). `WeightAlertBanner({ alert, now? })`, above everything, with the text of design 6.5: "Tu promedio semanal lleva {weeksAbove} semanas arriba de tu límite. Revisa tu plan con tu médico." and a close button "Cerrar aviso".
- Storage that fails (private mode) → the alert shows and closing only hides it until the next load.

- [x] **Step 1: Failing tests:** `null` → nothing; an alert → the banner first, before the marks of the sources; closing it hides it and stores the week; the next load in the same week → hidden; **closed on Sunday at 23:00 Mexico City → still hidden on that Sunday at 23:59, shown on Monday at 00:01 Mexico City** (Review Focus 5); the stale source mark keeps working from `staleSources`; no figure other than the weeks.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots against B5, both themes, 320 px.
- [x] **Step 5: PR** `feat: show the weight alert in inicio`.

### Task 15 (web): "Composición" in Cuerpo

**Needs** board B1.

**Files:**
- Create: `src/charts/CompositionLines.tsx`, `src/components/CompositionCard.tsx`, tests next to each
- Modify: `src/screens/CuerpoScreen.tsx`, `src/screens/CuerpoScreen.test.tsx`

**Interfaces:**
- Consumes: `Body['composition']`, `Body['stages']`, `Body['scaleLatest']` (only to know whether there was an upload), `ComparisonFigures`, `StageBands`, `placeStages`, `useKeepPeriod`.
- Produces: `CompositionLines({ fatMass: Series; muscleMass: Series; stages; animate })`, two weekly lines on one scale in kg, in shadcn `Chart`, each drawn only where it has data, with how they are told apart as B1 decides. `CompositionCard({ composition, stages, comparisonKind, asOf, uploaded, animate })`, after the body fat card.

- [x] **Step 1: Failing tests:** the headline with the change of each; muscle only in the last weeks → its line starts there and fat mass is whole; before any upload → "Sube tu CSV de la báscula en Ajustes" with a link that keeps the period, and no chart of muscle; "Comparar" → the figures of both under the chart; the stage bands as in the weight card; `aria-label` names both lines; the card keeps the height of its row at 1280 px.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots against B1 in 30 d, 90 d and Todo.
- [x] **Step 5: PR** `feat: show body composition in cuerpo`.

### Task 16 (web): "Último análisis" in Cuerpo

**Needs** board B2.

**Files:**
- Create: `src/components/ScaleLatestCard.tsx`, `src/scale-metrics.ts`, tests next to each
- Modify: `src/screens/CuerpoScreen.tsx`, `src/screens/CuerpoScreen.test.tsx`

**Interfaces:**
- Consumes: `Body['scaleLatest']`, `formatChange`, `formatAgo`.
- Produces: `SCALE_METRICS: Record<ScaleMetricKey, { name: string; format: (value: number) => string; unit?: string }>`: "Grasa visceral", "Agua corporal" (%), "Masa muscular" (kg), "Masa ósea" (kg), "Proteína" (%), "Metabolismo basal" (kcal), "Edad metabólica" (años). `ScaleLatestCard({ latest, now? })`, under "Composición", with the line "Último pesaje: 14 ene · Subido hace 3 días" and, after 45 days without an upload, "Sube un CSV nuevo".

- [x] **Step 1: Failing tests:** the 7 in order with value and change; a change of `null` → only the value; 0 → "Igual"; a metric without value → "Sin datos"; 44 and 46 days after the upload; `scaleLatest: null` → no card; the card does not change with the period.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots against B2.
- [x] **Step 5: PR** `feat: show the latest scale analysis in cuerpo`.

### Task 17 (web): three rows in the Informe

**Files:**
- Modify: `src/report-metrics.ts`, `src/components/ReportTable.tsx` (the comment of 10 metrics), `src/screens/InformeScreen.test.tsx`

**Interfaces:**
- Produces: `REPORT_METRICS` gains `muscleMass` ("Masa muscular", kg), `fatMass` ("Masa grasa", kg) and `visceralFat` ("Grasa visceral", one decimal, no unit). The group Cuerpo is `weight, bodyFat, muscleMass, fatMass, visceralFat` (design 6.3).

- [x] **Step 1: Failing tests:** 13 rows in their four groups; the three new ones in Cuerpo with their units; without scale data → "Sin datos para comparar" in muscle mass and visceral fat while fat mass compares; under 375 px the long names still head their figures.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots at 320 and 390 px.
- [x] **Step 5: PR** `feat: add the scale rows to the report`.

### Task 18 (web): what "Etapas" compares, in words

Itzli asked for this line on 2026-12-22. The redesign of the Informe is not part of M8.

**Files:**
- Modify: `src/screens/InformeScreen.tsx`, `src/screens/InformeScreen.test.tsx`

**Interfaces:**
- Produces: under the stage picker, when two stages are compared (`kind: 'average'`), the line "Compara el promedio de cada etapa. Para ver tu inicio contra hoy, usa Periodos → Todo." "Periodos → Todo" is a link to the Informe with `periodo=todo` and without `vista`, `ahora` and `antes`; it keeps `de`. The note under the table drops "Promedios de cada etapa." so it is not said twice.

- [x] **Step 1: Failing tests:** the line with two stages; not with "su primera semana" (`first_last`), not in "Periodos", not without stages; the link opens Periodos in Todo and keeps where it came from.
- [x] **Step 2:** watch them fail. **Step 3:** implement. **Step 4:** checks and screenshots at 320 and 390 px.
- [x] **Step 5: PR** `feat: say what the stages report compares`.

---

## Task 19 (web): end to end, upload a made-up CSV

**Files:**
- Create: `e2e/renpho.spec.ts`, `e2e/fixtures/renpho.csv` (made up, the headers of design 5.2)
- Modify: `e2e/seed.sql` (deletes the scale rows, the `renpho_csv` raw rows and the scale status of the e2e user, so each run uploads for the first time), `README.md`

- [x] **Step 1:** the test: sign in, open Ajustes, upload the file, read the summary, see the scale "Al día" in Fuentes, open Cuerpo in Todo and see "Composición" with both lines and "Último análisis"; upload it again and read "Este archivo ya estaba subido.".
- [x] **Step 2:** break it on purpose (send the file under another field name) and watch it fail.
- [x] **Step 3: PR** `test: upload the scale csv end to end`. Remove the container and the volume.

---

## Task 20: to production, and close M8

- [x] **Step 1:** bring `main` into `feat/m8` in both repos. Run all the checks and the whole app, web and API together, with a made-up user and a made-up CSV: **every state of design 8, in both themes**, ticked in a list in the final PR. With local made-up data: a source pushed behind on purpose shows as behind in Ajustes and in Inicio (done means 4); the alert on screen in both themes (done means 5); full deletion leaves the account, the settings and the stages (done means 6).
- [x] **Step 2: the live web with the new API.** Run the web of `main` against the API of `feat/m8`: Inicio, Cuerpo, Ajustes and the Informe look as today.
- [x] **Step 3:** the production backup (`pnpm backup:prod`, runbook `backups.md`) before the migration.
- [x] **Step 4:** open the PR `feat/m8` → `main` in tonalli-api. **Itzli merges.** Check the deploy with its migration, `/health` 200, and 401 without a session in `/sources`, `POST /renpho/csv` and `DELETE /data`.
  *Done 2026-12-22 (tonalli-api#118). Then the daily table was rebuilt once with `daily:rebuild:prod -- --all`, because fat mass is a new column and was empty in the history.*
- [x] **Step 5:** then the one of tonalli-web. **Itzli merges.** Open `/ajustes`, `/cuerpo?periodo=todo` and `/informe` directly by address, and reload.
  *Done 2026-12-22 (tonalli-web#77): the three addresses answer 200 with the new version. The screens with a session are Step 6.*
- [x] **Step 6 (Itzli, not the agent):** on the iPhone, from Ajustes, upload his full CSV; read the summary; upload it again and see that nothing new is stored (done means 1). Cuerpo in Todo shows "Composición" with the stage bands (done means 2), and "Último análisis". Both themes. **Nobody runs `DELETE /data` in production.**
  *Done 2026-12-22: the second upload stored nothing new, and Itzli says that everything looks right on the iPhone.*
- [x] **Step 7: one Informe row checked with SQL.** Muscle mass between two of his stages: a read-only query against the app, as in M7, **outside the repo**. The note only says whether it matches (done means 3).
  *Done 2026-12-22: it matches.*
- [ ] **Step 8:** check that the images of every phase are in the private `posts/` folder: boards, built screens at 390 and 1280 px in both themes, made-up data only.
  *The built screens are there. The boards are in another private folder.*
- [x] **Step 9: PR** `docs: close m8`:
  - `docs/retrospective-v1.md`: the series retrospective, a draft for Itzli to correct, with the architecture and the four data flows (Health, Hevy, the scale, a query) explained without help (PRD metric), without real counts (done means 7).
  - `docs/roadmap.md`: M8 and version 1 closed, and the polish round next (profile button, Informe redesign, period crossfade, theme selector).
  - `README.md` of both repos: the new routes, cards and the upload.
  - `docs/learnings/<date>-m8-scale-and-sources.md`: a draft for Itzli to correct.
  - The boxes of this plan, and what changed while building it.

**PRs:** 9 partial in the API and 10 in the web, 2 final and 1 of documents. The split allowed in Task 3 would add one.

## What changed while building it

**Split or added**

- **Task 3 was split** into #104 (reading one file, with the API's errors) and #105 (the route), as the task allowed.
- **A second migration** (#112) indexes the references to `raw_payloads`. With a large made-up history, deleting everything went from seconds to under one second.
- **The API says two dates that the web cannot know.** `lastWorkoutAt` in `GET /sources` (#113): the last sync is not the last workout. `muscleMassSince` in `GET /body` (#115): deducing the start of the CSV from the empty weeks would be wrong after a pause in the weigh-ins.
- **The deletion dialog also talks about Hevy** (#114, tonalli-web#70): its history comes back with the next sync, unless it is disconnected first. Itzli asked for it.

**Decided while building**

- **A deletion never runs beside a Hevy sync** (#111). It answers `409 SYNC_IN_PROGRESS` and deletes nothing. The sync would save its cursor afterwards, and the history would not come back.
- **A file with the right headers and no weigh-in that can be read is an error,** not an empty success (#105). Otherwise the scale would say "Al día" with nothing new.
- **A repeated good file clears an old error, and does not move the date of the last upload** (#117). The first version did not touch the state, so "Con error" stayed after going back to the good file. The local check of Task 20 found it.
- **Rows with an impossible date are skipped** (#116): before 2015, or more than one day ahead. One row from 1970 would stretch "Todo" to that year, and only the full deletion would undo it.
- **"Último análisis" compares only with a weigh-in from 15 to 45 days before** (#109, D12). Without one, the note is "Aún no hay un pesaje de hace unos 30 días para comparar.", in place of a first-upload note that was not always true.
- **A period with one week of data shows its value** in "Composición", with "Una sola semana con datos en este periodo" (tonalli-web#76).

**Different from the text of the tasks,** because the approved boards decided it: "Composición" is two stacked charts and not two lines on one scale (Task 15), "Último análisis" is a table (Task 16), and "Semanas para la alerta" is the fourth row of "Metas" (Task 12).

**How it was merged.** With Itzli's approval, Claude reviewed and merged the partial PRs into `feat/m8`. The two final PRs to `main` were merged by Claude too, when Itzli asked for it. The built screenshots are not in the PRs: they are in the private folder.

In all, 15 PRs of code and 2 of documents into `feat/m8` in the API, 12 in the web, and the 2 final ones.

**Left for the polish round** (roadmap): four small visual details of the last check. At least two are older than M8.

## Where each part of the design is

| Design | Tasks |
|---|---|
| 1, "Done means" | 1: 20 (Step 6). 2: 15, 20. 3: 8, 17, 20 (Step 7). 4: 4, 11, 14, 20. 5: 14, 20. 6: 9, 13, 20. 7: 20 |
| 2.1 Composition, rows, "Último análisis" | 6, 7, 8, 15, 16, 17 |
| 2.2, 2.3 Upload from the app, read by the API | 3, 11 |
| 2.4, 2.5 Every weigh-in stored, rule 1, rule 9 | 1, 2 |
| 2.7 Summary of the upload | 3, 11 |
| 2.8 Sources | 4, 11 |
| 2.9 Alert | 5, 12, 14 |
| 2.10 Deletion | 9, 13 |
| 2.11 Retrospective | 20 |
| D1, D4 Fat mass and the daily columns | 1 |
| D2, D3 Muscle mass, the 7 metrics | 2 |
| D5 One weigh-in a week | 6 |
| D6, D7 What the scale state measures; not in Inicio | 4 |
| D8 Closed in the browser | 14 |
| D9 `BORRAR TODO` | 9, 10, 13 |
| D10 Time zone | 2 |
| D11, D13 Same file, failed file | 3 |
| D12 "Último análisis" | 7, 16 |
| 4, 5 The CSV and its ingestion | 2, 3 |
| 6.1 to 6.5 Screens | 11 to 18 |
| 7 API | 3 to 9 |
| 8 States | 11 to 16, and all of them again in 20 |
| 9 Tests | In each task; end to end in 19; by hand in 20 |
| 10 Risks | Format change 2; fixtures in every task; deletion 9, 13, 20 (backup, never in production); file upload 3 |
| 11 Other documents | 1, 3, 5, 7, 9, 20 |
| Itzli's request of 2026-12-22 (the line in "Etapas") | 18 |
