# Polish round: profile menu, theme, Informe, period crossfade and small fixes. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status:** the design, its boards and this plan are approved (2026-12-22). **Built and live since 2026-12-22.** The checks on the iPhone are pending (Task 14, Step 4). The differences are in "What changed while building it", near the end.

**Goal:** close stage 1: a profile menu with the stored data, the theme and sign out; Informe as cards; a crossfade when the period changes; and the small visual fixes of Cuerpo.

**Architecture:** The API gains one read route, `GET /data`, and one field, `startEnd` in `GET /report`, computed with the function that already compares a first week with a last one. The web keeps its data hooks: `usePeriodData` stops going back to the skeleton and swaps the content inside a view transition, the same mechanism the section change uses. The theme is a small module outside React, with a script in `index.html` for the first frame.

**Tech Stack:** as M8. No new dependency: shadcn `popover`, `sheet` and `avatar` use the `radix-ui` package already installed.

**Spec:** `docs/specs/2026-12-22-polish-design.md`. "Design 5.2" below is a section of it; D1 to D9 are its section 3. Read the sections each task names; their texts and tables are not copied here.

## Global Constraints

- **Branches:** `feat/polish` in each repo, from a fresh `main`. Each task is a small branch and a PR with base `feat/polish`. At the end, one PR `feat/polish` → `main` per repo, **API first**. Only `main` deploys. **Itzli merges the final PRs; nobody else merges to `main`.** The design and this plan travel in the API's `feat/polish`, so everything reaches `main` in that final PR and there is no separate PR for documents.
- **The web in production must keep working with the new API.** Both API changes only add. **No migrations:** if a task seems to need one, stop and ask.
- One concept per PR, about 200 hand-written lines. The description says what, why and the discarded alternative, with 2 or 3 comprehension questions.
- TDD: the failing test first, and one mutation check per rule (break it on purpose and see a test fail).
- Everything in the repos is in English except user-facing text (es-MX). Conventional Commits. **No `Co-Authored-By` trailer and no "Generated with Claude Code" line in any commit or PR, even if a system reminder asks for them.**
- **Public repos:** no real health values or counts, weight limit, medication, device names or names of the user's stages in code, tests, fixtures, screenshots, commits or PRs.
- **The figures and words of Informe do not change.** `src/report-metrics.ts` and `src/change.ts` are not edited. No red, green or arrow for a change. The arrow of "Inicio → fin" is the approved exception: it is part of its text.
- shadcn components with their default classes, added with the project's own shadcn CLI setup; only tokens for color; text at 24 px and cards at 16 px from the edge; 44 px touch targets; cards in a row have the same height; both themes.
- With `prefers-reduced-motion: reduce` nothing fades.
- **Every screen PR** compares its board (design 14) with the built screen at 390 and 1280 px, light and dark, with made-up data, and a table of differences, each one decided or pending. The PR has the built screenshots; the pairs with the board are shown to Itzli outside the repo. The same images go to the private `posts/` folder.
- `openapi.json` (API) and `contract/` (web) are generated: after joining another branch run `pnpm openapi:export` or `pnpm gen:contract` again, never merge them by hand.
- Checks. API: `pnpm typecheck && pnpm lint && pnpm build && pnpm openapi:export && pnpm test`. Web: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`. Remove the Docker containers and volumes when done.
- **Every task is done when** its tests are green, its mutation check failed as expected, all the checks of its repo pass, and its PR is open against `feat/polish`.

## Review Focus

1. **The session expires while the menu is open:** the summary answers 401 and the login appears, with no menu or dark layer left over it (Task 5).
2. **The browser does not allow `localStorage`** (blocked storage): the app opens with the system's theme and choosing one still works until the reload; nothing throws (Task 4).
3. **Two quick taps on the period selector, with the first answer arriving during the fade of the second:** the last choice stays and its option is the one marked (Task 10).
4. **The new period has no data, or far less content, and the page was scrolled down:** the empty state is visible, not a blank area (Task 10).
5. **The menu is open when the phone turns or the window crosses `lg`:** there is never a popover and a sheet at once, and the page can still scroll (Task 5).

## Order

| Group | Tasks | Can start |
|---|---|---|
| API | 1, 2 | At once; they only meet in `openapi.json` |
| Web: contract and theme module | 3, 4 | 3 after 1 and 2; 4 at once |
| Web: profile menu | 5, 6, 7 | 5 at once; 6 after 3 and 5; 7 after 4 and 6 |
| Web: Informe | 8, 9 | 8 at once; 9 after 3 and 8 |
| Web: crossfade | 10, 11 | 10 after 9 (same screen); 11 after 10 |
| Web: small fixes | 12 | After 10 (same files) |
| Close | 13, 14 | Last |

---

## Slice 1 (API)

### Task 1 (API): `GET /data`

**Files:** create `src/data/data-summary.service.ts`, `src/data/data-summary.dto.ts`; modify `src/data/data.controller.ts`, `src/data/data.module.ts`; test `test/data-summary.e2e-spec.ts`; docs: the route in the tech spec, section 11.

**Interfaces, produces:**

```ts
export class DataSourceSummaryDto { source!: SourceName; count!: number; firstDay!: string | null; lastDay!: string | null }
export class DataSummaryDto { firstDay!: string | null; sources!: DataSourceSummaryDto[] } // health, hevy, renpho
class DataSummaryService { summary(userId: string): Promise<DataSummaryDto> }
```

Rules in design 10.1. `SourceName` comes from `src/sources/source-state.ts`.

- [x] **Step 1: failing tests**, with made-up rows:
  - `a day in the three Health tables and with a Health workout counts once`: 1 day in all four → `count: 1`. Add a day only in `sleep_nights` → `2`.
  - `a day that only exists in daily_summary does not count`.
  - `a deleted Hevy workout does not count, nor does its day`: the deleted one is the latest → `lastDay` is that of the one before.
  - `a weigh-in counts once, whatever its metrics`: 7 metrics with one `measured_at` → `count: 1`.
  - `days are those of Mexico City`: a weigh-in at `2026-03-11T05:30:00Z` → `lastDay: '2026-03-10'`.
  - `without data`: `{ firstDay: null, sources: [three with 0, null, null] }`; the same after `DELETE /data`, with the Hevy connection still there.
  - `only the user's rows`, and `401` without a session.
- [x] **Step 2:** `pnpm test test/data-summary` → FAIL with 404.
- [x] **Step 3:** implement with one query per source, in parallel. Health is a `UNION` (not `UNION ALL`) of `day`, `local_day`, `wake_day` and the `local_day` of workouts with `origin = 'apple_health'` that are not deleted.
- [x] **Step 4:** run again → PASS. Mutation: change `UNION` to `UNION ALL` → the first test fails.
- [x] **Step 5:** commit `feat: summarize the stored data of each source`.

### Task 2 (API): the start and end of each stage in the report

**Files:** modify `src/reports/report.service.ts`, `src/reports/report.dto.ts`; test `test/report.e2e-spec.ts`; docs: M7 design 8.3.

**Interfaces, produces** (a new field of `ReportMetricDto`; rules in design 7.3 and 10.2):

```ts
export class StartEndDto { start!: number; end!: number }
export class StagesStartEndDto { before!: StartEndDto | null; now!: StartEndDto | null }
startEnd!: StagesStartEndDto | null;
```

- [x] **Step 1: failing tests:**
  - `between two stages, startEnd of the five Cuerpo metrics equals the report of each stage alone`: for each metric, `startEnd.now` equals `before` and `now` of `?stage=<now>&against=first_week`, and `startEnd.before` those of the other stage.
  - `a stage with data in only one week has no start and end`: that side is `null`, the other is not.
  - `startEnd is null` for `steps` and the other seven metrics, for a metric with `no_data_to_compare`, by period, and against `first_week`.
- [x] **Step 2:** `pnpm test test/report` → FAIL: `startEnd` is undefined.
- [x] **Step 3:** implement with `compareDays(days, key, { kind: 'first_last', within })` for each side, over the days already read. `rangeRead` already covers both stages. No new query.
- [x] **Step 4:** run → PASS, and no other expectation of the file changed except the new field. Mutation: swap `before` and `now` → the first test fails.
- [x] **Step 5:** commit `feat: add the start and end of each stage to the report`.

---

## Slice 2 (web): contract and theme

### Task 3 (web): the new contract and its call

**Files:** regenerate `contract/openapi.json` and `src/api/contract.d.ts` with `pnpm gen:contract`; create `src/api/data-summary.ts` with its test; modify `src/test/report.ts` (`startEnd: null` by default); create `src/test/data-summary.ts`.

**Interfaces, produces:** `type DataSummary = components['schemas']['DataSummaryDto']`; `getDataSummary(baseUrl = apiUrl): Promise<DataSummary>`; `makeDataSummary(over?: Partial<DataSummary>): DataSummary`.

- [x] **Step 1:** failing test: `getDataSummary` calls `/data` with `credentials: 'include'`, returns the body, and rejects with the API's code on an error.
- [x] **Step 2:** implement like `src/api/sources.ts`; checks green; commit `feat: read the summary of the stored data`.

### Task 4 (web): the theme, applied, copied and saved

**Files:** create `src/theme/theme.ts` with `theme.test.ts`; delete `src/theme/system-theme.ts` and its test, moving their two cases; modify `src/main.tsx`, `index.html`, `src/styles/global.css` (`color-scheme`), `src/components/AuthGate.tsx`. Read design 6, D5, D9.

**Interfaces, produces:**

```ts
export type Theme = UserSettings['theme']; // 'light' | 'dark' | 'system'
export function startTheme(): () => void;                               // applies the copy, follows the system; returns the clean-up
export function currentTheme(): Theme;
export function subscribeTheme(onChange: () => void): () => void;       // for useSyncExternalStore
export function chooseTheme(theme: Theme): Promise<'saved' | 'device'>; // 'device' when saving failed; never rejects
export function syncTheme(): Promise<void>;                             // with a session; never rejects
```

The copy is two keys of `localStorage`: `tonalli-theme` (the value) and `tonalli-theme-unsaved` (`1` while it is not saved).

- [x] **Step 1: failing tests:**
  - `choosing applies the class at once, before the API answers`, sends `PUT /settings` with only `{ theme }`, and resolves `saved` with no unsaved mark.
  - `a failed save keeps the theme and marks it`: resolves `device`, `tonalli-theme-unsaved` is `1`.
  - `on sync the API wins`: copy `light`, API `dark` → `dark`, and the copy too.
  - `an unsaved copy wins over the API and is saved again`: copy `dark` with the mark, API `system` → stays `dark`, one `PUT`, no mark.
  - `an answer that arrives after a choice does not undo it`.
  - `when two choices are quick, the last one is the one saved`: the `PUT` of the second is sent after the first settles.
  - `a failed read keeps the copy`; `an unknown value in the copy is system`; `in system it follows a change of the device, and in dark it does not`.
  - `without localStorage nothing throws` (getter that throws): the choice works on the page.
- [x] **Step 2:** run → FAIL. **Step 3:** implement. `AuthGate` calls `syncTheme()` once each time it gets to `signedIn`.
- [x] **Step 4: the first frame.** An inline script in the `<head>` of `index.html`, before any style, reads `tonalli-theme` inside a `try` and sets the class `dark` with the same rule. Test: the script of `index.html`, run in jsdom with each copy and each system preference, leaves the same class as `startTheme()`.
- [x] **Step 5:** `:root { color-scheme: light }` and `.dark { color-scheme: dark }`. Mutation: ignore the unsaved mark → its test fails. Commit `feat: apply, copy and save the theme`.

---

## Slice 3 (web): the profile menu

### Task 5 (web): the button, the menu and "Cerrar sesión"

**Files:** create `src/components/ProfileMenu.tsx` with its test, `src/components/ui/popover.tsx`, `sheet.tsx`, `avatar.tsx` (shadcn CLI); modify `Navigation.tsx` (the place at the bottom of the sidebar), `AppShell.tsx` (the place at the top right and the date), `AuthGate.tsx`, `AjustesScreen.tsx`; update `routes.test.tsx`, `session.test.tsx` and the tests of those components. Board `perfil-B`, `perfil-correo-largo`. Design 5.1, 5.2.

**Interfaces, produces:** `useMe(): Me` from `AuthGate.tsx`, for anything inside it; `ProfileMenu(): ReactNode`, which chooses popover or sheet with `useWideScreen()`. The header is outside `AuthGate`, so the phone's button is rendered from inside it and placed in the header with CSS or a portal: **`AuthGate` stays the only owner of the session.**

- [x] **Step 1: failing tests:**
  - `the button is called "Tu perfil" plus the email and shows its first letter in upper case`; without a session there is no button.
  - `the menu closes with Escape, and the focus goes back to the button`; it closes on a change of screen.
  - `"Cerrar sesión" of the menu ends the session and opens the login`; `Ajustes no longer has it`.
  - `the header has the short weekday with a session, and also the short month below 360 px`: "Mié 30 de septiembre", "Mié 30 sep"; a screen reader gets the full date. Without a session the header does not change.
  - `when the session expires with the menu open, only the login is left` (Review Focus 1).
  - `crossing lg with the menu open closes it and the page can scroll` (Review Focus 5).
- [x] **Step 2:** run → FAIL. **Step 3:** implement. The sheet has no drag handle: shadcn's does not drag.
- [x] **Step 4:** checks, mutation (leave the menu open on a change of screen), screenshots at 320, 390 and 1280, with the date "Miércoles 30 de septiembre" and with a long email. Commit `feat: sign out from a profile menu`.

### Task 6 (web): the summary in the menu

**Files:** create `src/components/DataSummaryList.tsx` with its test; modify `ProfileMenu.tsx`. Board `perfil-B` (open, loading, error, no data, low window). Design 5.2 and 5.3.

**Interfaces, consumes:** `getDataSummary`, `makeDataSummary` (Task 3).

- [x] **Step 1: failing tests:**
  - `asks for the summary each time it opens, and not before`.
  - `shows the three sources` with the texts of design 5.2, "300 días", "90 entrenos", "120 pesajes", and "Datos desde el 6 de octubre de 2025". With a count of 1: "1 día", "1 entreno", "1 pesaje".
  - `a source without data says "Aún no hay datos"`; without any data there is no "Datos desde".
  - `if it fails, says it, "Reintentar" asks again, and "Cerrar sesión" works`.
  - `the link to Ajustes keeps the period and closes the menu`.
- [x] **Step 2:** run → FAIL. **Step 3:** implement; dates with `src/dates.ts`.
- [x] **Step 4:** checks, mutation (ask on mount of the button), screenshots, also at 1280x640 and at 1280x480, where it must scroll inside. Commit `feat: show the stored data in the profile menu`.

### Task 7 (web): the theme in the menu

**Files:** create `src/components/ThemePicker.tsx` with its test; modify `ProfileMenu.tsx`. Board `perfil-B`. Design 5.2, 6.

**Interfaces, consumes:** `currentTheme`, `subscribeTheme`, `chooseTheme` (Task 4).

- [x] **Step 1: failing tests:** `marks the current theme` (a radio group called "Tema": Claro, Oscuro, Sistema); `choosing "Oscuro" adds the class dark and leaves the menu open`; `tapping the chosen one again leaves it`; `if saving fails says "No se pudo guardar. Se aplicó solo en este dispositivo."`, in a `role="status"`, and it goes away with a choice that is saved; `works while the summary loads and when it failed`.
- [x] **Step 2:** run → FAIL. **Step 3:** implement with `ToggleGroup`, as `PeriodBar` does.
- [x] **Step 4:** checks, mutation, screenshots; the message has no board, so it is shown to Itzli. Commit `feat: choose the theme in the profile menu`.

---

## Slice 4 (web): Informe

### Task 8 (web): one card per group

**Files:** create `src/components/ReportCards.tsx` with its test; delete `src/components/ReportTable.tsx`; modify `src/screens/InformeScreen.tsx` and its test. Boards `informe-A-periodos`, `-todo`, `-cargando`, `-error`, `-sin-etapas`. Design 7.1, 7.2, 7.5 and the back link of 9.

**Interfaces, produces:** `ReportCards({ report }: { report: Report })`. It uses `REPORT_GROUPS`, `REPORT_METRICS`, `formatChange`, `withUnit` and `NOTHING_TO_COMPARE` as they are.

- [x] **Step 1: failing tests:**
  - `four tables, one per group`, with the captions "Cuerpo: antes, ahora y cambio de cada dato" and so on, the headers Dato, Antes, Ahora and Cambio, and 5, 3, 3 and 2 rows.
  - The existing test of the 13 rows keeps **the same expected figures**: `figures('Peso')` is still `['82.3 kg', '80.9 kg', '−1.4 kg']`. Only the way to find the groups changes.
  - `the badge is the same with a rise, a fall and no change`: equal `className` in the three.
  - The tests of "Sin datos para comparar", other weeks and quick changes stay green.
- [x] **Step 2:** run → FAIL. **Step 3:** implement with shadcn `Table`, `Card` and `Badge` (`secondary`). Each metric is written once: phone and desktop are the same elements with other CSS, with the roles written as today. The skeleton has the shape of the cards.
- [x] **Step 4:** the back link: `has-[>svg]:px-1`, so its arrow starts at the edge of the title.
- [x] **Step 5:** checks, mutation (swap before and now), screenshots at 320, 390 and 1280. Commit `feat: show the report as one card per group`.

### Task 9 (web): "Inicio → fin", and long stage names

**Files:** modify `ReportCards.tsx`, `StagePicker.tsx`, `InformeScreen.tsx` and their tests. Boards `informe-A-etapas`, `-etapas-cargando`, `-nombre-largo`. Design 7.3, 7.4.

**Interfaces, consumes:** `startEnd` of Task 2, through the contract of Task 3.

- [x] **Step 1: failing tests:**
  - `between two stages each Cuerpo metric adds its start and end`: "antes 76.9 → 75.1" and "ahora 75.2 → 76.4", read as "76.9 a 75.1" by a screen reader, in a column called "Inicio y fin de cada etapa".
  - `a side without start and end is left out`; with neither there is no line; by period and against the first week there is no line, column or explanation.
  - `the explanation is said once`, with the text of design 7.3.
  - The test `a name of 60 characters fits in its list` changes on purpose: up to two lines, then cut. Two names that start the same and differ in the second line are both readable at 390.
  - `on choosing another stage its dates change at once, and its weeks wait for the report`: the old number of weeks never shows under the new name, and the line keeps its height.
- [x] **Step 2:** run → FAIL. **Step 3:** implement.
- [x] **Step 4:** checks, mutation (keep the old weeks), screenshots at 320, 390 and 1280. Commit `feat: show the start and end of each stage`.

---

## Slice 5 (web): the crossfade

### Task 10 (web): keep the content and fade, in the four screens with `usePeriodData`

**Files:** create `src/crossfade.ts` with its test; modify `src/hooks/use-period-data.ts` and its test, `CuerpoScreen.tsx`, `ActividadScreen.tsx`, `EntrenosScreen.tsx`, `InformeScreen.tsx`, `src/styles/global.css`; docs: Horizonte 2 design 7. Design 8, D7, D8.

**Interfaces, produces:**

```ts
/** Runs a change of state inside a 220 ms fade of the page, or at once without support or with reduced motion. */
export function crossfade(update: () => void): void;
export type PeriodData<T> = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; data: T; key: string; waiting: boolean };
```

`key` is the period the data answers. `waiting` is true from a new choice until its answer.

**How:** `document.startViewTransition(() => flushSync(update))`, with `data-fade="period"` on `<html>` until it finishes. The root fades, as in the section change, so nothing needs a `view-transition-name` and the parts that do not change look still. CSS: 220 ms for `html[data-fade=period]::view-transition-group(root)`. Handle the rejected promises of a skipped transition.

**Two traps:**

- The charts keep `animate` true while they are mounted, so new points would replay their entrance. The content gets `key={state.key}`: a new period mounts it again, when `useFirstTime` is already false.
- While waiting, the selector has the new period and the content the old one. **Everything that describes the content takes its period from the data, not from the address**: the dates of `PeriodBar`, texts such as the name of the period, and `comparison`.

- [x] **Step 1: failing tests of the hook:**
  - `a new key keeps the data and waits`: `{ kind: 'ready', data: old, key: 'a', waiting: true }`, then the new data with `waiting: false`. It replaces the test "a new key loads again from loading".
  - `from loading or error, a new key starts from loading`; `retry starts from loading`; `an error after a new key is error`.
  - `only the last answer counts` and `reload` stay, and `reload` and `show` do not fade.
- [x] **Step 2: failing tests of `crossfade`:** without `startViewTransition` it updates at once; with reduced motion it does not call it; with it, `data-fade` is there during the transition and gone after, also if it is skipped.
- [x] **Step 3: failing tests of each screen:** `the old figures stay, in an area with aria-busy, until the new ones arrive`; `the compared dates change with the figures`; `the entrance does not run again`; `an error replaces the content and "Reintentar" shows the skeleton`.
- [x] **Step 4:** implement. After 300 ms of waiting the content dims to 60 % with a CSS delay, without a timer.
- [x] **Step 5: in a real browser,** at 390 and 1280: quick taps on three options during the fade (Review Focus 3), and "Todo" scrolled to the bottom, then a period without data (Review Focus 4). If the empty state is out of sight, scroll to the start of the content.
- [x] **Step 6:** checks, mutation (remove the `key`), a short recording and the dimmed state for Itzli, since it has no board. Commit `feat: crossfade the screens when the period changes`.

If the PR passes 300 lines, split it: hook, `crossfade` and Informe first; the other three screens after.

### Task 11 (web): the crossfade in Ejercicio

**Files:** modify `src/screens/EjercicioScreen.tsx` and its test. Design 8.

Ejercicio has its own loader because its title and records stay while the charts load. Keep that; only the charts change.

- [x] **Step 1: failing tests:** `the charts of the old period stay, with aria-busy, until the new ones arrive`; `the text without sessions names the period of the data, not the one just chosen`; `going to another exercise starts from the skeleton`; `an unknown exercise still says so`.
- [x] **Step 2:** implement with `crossfade`, replacing the loader with `usePeriodData` only if the "not found" case and the title keep working with it. Checks, mutation, commit `feat: crossfade the charts of an exercise`.

---

## Slice 6 (web): small fixes

### Task 12 (web): the five details of Cuerpo

**Files:** modify `src/charts/weekly-line-geometry.ts`, `src/charts/WeeklyLine.tsx`, `src/components/PeriodBar.tsx`, `src/screens/CuerpoScreen.tsx` and their tests. Board `cuerpo-detalles`. Design 9.

**Interfaces, produces:**

```ts
export function findPlace(text: string, places: Label[], lines: (Point | null)[]): Label | null; // null: no free place
export function placeLabel(...): Label;                                                          // as today: findPlace(...) ?? places[0]
export function namedWeeks(count: number, weekWidth: number, longestDate: number): number[];     // longestDate in characters
```

- [x] **Step 1: failing tests:**
  - `without a free place findPlace is null`; the tests of `placeLabel` do not change, because the limit's label is always written.
  - `"Donde sueles estar" is not written when the line crosses every place`, and is when one is free.
  - `the name of a gap is written only if it fits in its hatch`: a gap as wide as the text, and one a pixel narrower. The tooltip and the description still have it.
  - `two dates never touch`: for 5 to 265 weeks and plots of 230 to 330 px, with dates of 6 and 8 characters, the drawn boxes, with their real anchors, are at least 4 px apart; the first and the last week always have theirs; never more than 4, except when every week has room.
  - `the loading cards are not wider than the screen`: `grid-cols-1` in the grid; the two title blocks have `gap-4`.
- [x] **Step 2:** run → FAIL. **Step 3:** implement. As many dates as fit up to 4, with 1.5 widths of the longest date plus 6 px between weeks; `lg:gap-3` in the column of `PeriodBar`.
- [x] **Step 4:** check Actividad, Entrenos and Composición too: they share `PeriodBar` and `WeeklyLine`. Checks, one mutation per rule, before and after at 320, 390 and 1280. Commit `fix: keep the texts of Cuerpo from touching`.

If the PR passes 250 lines, split the charts from the layout.

---

## Task 13 (web): end to end

**Files:** create `e2e/profile.spec.ts`; modify `e2e/period.spec.ts`. Local only, made-up seed.

- [x] `the chosen theme survives a reload`: choose "Oscuro", reload, and `<html>` has the class `dark` **before the app's script runs** (block it with `page.route`).
- [x] `the menu shows the stored data and signs out`: the counts equal those of `e2e/seed.sql`.
- [x] `changing the period keeps the content`: with a slow answer, the old figure is visible, and the skeleton never shows.
- [x] With `reducedMotion: 'reduce'`, `document.getAnimations()` is empty after changing the period.
- [x] Commit `test: cover the profile menu, the theme and the crossfade`.

## Task 14: to production, and close stage 1

- [x] **Step 1:** a review of the whole branch in each repo, against the design, and the complete checks. Fix before the final PRs.
- [x] **Step 2 (Itzli):** merge the API's PR. Check `/health`, `/data` without a session (401) and that the live web works as before.
  *Done 2026-12-22 (tonalli-api#124): `/health` answers, and `/data` and `/report` answer 401 without a session.*
- [x] **Step 3 (Itzli):** merge the web's PR. The web's contract must match production.
  *Done 2026-12-22 (tonalli-web#92): the new version is live, with the theme script in its `<head>`, and the login loads. The screens with a session are Step 4.*
- [ ] **Step 4 (with Itzli):** on the iPhone and on the computer, the six points of "Done means" (design 1). The counts are compared with a read-only SQL query outside the repo, and are not written down anywhere public.
  *Pending. On the iPhone, also: quick taps on the period selector during the fade, "Antes" visible in Informe, one card with VoiceOver, and the hidden "Cerrar" of the menu.*
- [ ] **Step 5:** close: roadmap, both READMEs, the learning note, the screenshots in `posts/`, and "What changed while building it" at the end of this plan.
  *The documents are done; the README of the web was already right after tonalli-web#91. Still to check: that `posts/` has the images of every phase.*

---

## What changed while building it

**Added**

- **A tap during the fade had to be rescued** (Task 10, tonalli-web#86). While the page fades, the browser gives every tap to `<html>`, so the second of two quick choices was lost, in Chromium and in WebKit. `src/tap-through-fade.ts` ends the fade and gives the click to its element.
- **No fade with something open.** A press inside an open dialog fell outside it and closed it, and the typed dates were lost (Task 11, tonalli-web#87). The profile menu on desktop had the same problem, seen in the review of Task 11 and fixed at the end (tonalli-web#90).
- **No fade during a section change** (Task 10). It would cut the transition of the router and leave an error that nobody handles.
- **What stays outside the content dims too:** the compared dates and the lines of Actividad. They describe the old figures, so they must not look new.
- **The error state of `usePeriodData` carries its cause** (Task 11), so Ejercicio can still say that an exercise does not exist.

**Different from the text of the tasks**

- **Entrenos does not scroll after a period without data** (Task 10, Step 5). Its sessions stay in view, so there is no blank area, and a scroll would move someone who is reading them.
- **Only the skeleton of Cuerpo has `grid-cols-1`** (Task 12). In the loaded screen, the same class cut the figures of "Último análisis" at 320 px.
- **Fewer dates in some charts** (Task 12). With the room that the task asks for, a 7 d chart can go from five dates to three on a phone. When every week fits, every week has its date, in any period.
- **The first-week option takes up to four lines** (tonalli-web#90). With a 20 px font at 375 px it needs the four, measured.
- **The tests of the four screens in Task 10 were written after the code,** so they never failed first. The mutation checks show that they can fail.

**How it was done**

- The tasks ran one at a time, in order, although the plan allowed some in parallel. It avoided conflicts in `openapi.json` and in the shared screens.
- Task 10 was one PR, over the 300 lines, with its commits split where the plan split the PR: the new type of the hook touches the four screens.
- The changes to the M7 and Horizonte 2 designs went in one PR of documents in this repo (#122), not in the PRs of the web.
- The screenshots are not in the PRs. They are in the private folder.
- Claude reviewed and merged the partial PRs. The two final ones were merged by Claude too, when Itzli asked for it.

**Known limits, accepted**

- A mouse press that opens a list during the fade is lost. A dialog opened with the keyboard while a fade is already running is not protected.
- Two open tabs do not tell each other about a change of theme, and a save that never answers holds the next ones until the page is loaded again.
- Crossing `lg` with the menu open closes it, and the focus is not given back to the button.

In all, 4 PRs into `feat/polish` in the API, 13 in the web, and the 2 final ones.

## Where each part of the design is

| Design | Task |
|---|---|
| 5.1, 5.2 Button, menu, sign out (D1) | 5 |
| 5.2, 5.3 Summary and its states (D3, D4) | 1, 3, 6 |
| 6 Theme (D2, D5, D9) | 4, 7 |
| 7.1, 7.2, 7.5 Informe | 8 |
| 7.3, 7.4 Stages (D6) | 2, 9 |
| 8 Crossfade (D7, D8) | 10, 11 |
| 9 Small fixes | 8 (back link), 12 |
| 10 API | 1, 2, 3 |
| 11 Tests | Each task, 13 |
| 13 Other documents | 1, 2, 10, 14 |
