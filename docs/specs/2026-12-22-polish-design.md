# Polish round design: profile menu, theme, Informe, period crossfade and small fixes

Date: 2026-12-22. Status: **approved by Itzli** (2026-12-22). Parent documents: roadmap (the polish round), Horizonte 2 design (`2026-12-21-horizonte-2-design.md`), M7 design (`2026-12-21-m7-design.md`), M8 design (`2026-12-22-m8-design.md`). Plan: `docs/plans/2026-12-22-polish-round.md`.

**Built and live since 2026-12-22.** Where the result is different from what was approved, the section says it after *Built:*.

**Read sections 2 and 3 first.** They hold every decision: section 2 is what Itzli chose, and section 3 is what this design proposed and he approved.

All example numbers, dates and names are made up. No real health value goes into this repo. The approved boards are private images, outside the repos; this document says in words what they show.

## 1. Goal and scope

**Goal:** close stage 1. The app already answers its questions; this round removes what feels awkward or flat when it is used every day.

**In:**

1. **Profile menu**, with a summary of the stored data, the theme and "Cerrar sesión".
2. **Theme selector:** light, dark or the system's.
3. **New design for Informe**, with the start and end of each stage.
4. **Crossfade** when the period changes.
5. **Small visual fixes** in Cuerpo and Informe.

**Out:**

| Left out | Why |
|---|---|
| New sources, metrics or rules | It is a polish round. The two API changes only read data that is already stored |
| A profile screen, or name, age and height | Considered and dropped by Itzli: it would be a second Ajustes |
| Good or bad colors in Informe | Decided before: whether a change is good depends on the stage |
| A morph between two charts, or replaying their entrance | Decided with the crossfade |
| The icons of the installed app, and a command that cleans the raw data again | Known gaps that nobody notices in daily use. They stay on the list |

**Done means:**

1. On the iPhone, signing out and changing the theme take two taps from any screen.
2. The counts and dates of the menu match a SQL query on production.
3. A chosen theme survives a reload with no flash of the other one, and shows on another device after signing in or reloading there.
4. Every figure of Informe is the same as before the redesign, for a period, two stages and one stage.
5. Changing the period never shows an empty screen, and with reduced motion nothing fades.
6. Each fix of section 9 holds at 320, 390 and 1280 px.

## 2. Decisions taken with Itzli

| # | Decision |
|---|---|
| 1 | The profile button opens a menu that **already shows everything**: data summary, theme and sign out. Popover on desktop, sheet from the bottom on a phone. No separate screen |
| 2 | Informe is **one card per group**: "ahora" large, "antes" quiet, the change in a neutral badge. All 13 metrics stay |
| 3 | No green or red, no arrows and no "mejor" or "peor" in Informe |
| 4 | The crossfade lasts 200 to 250 ms: the old chart fades out, the new one fades in and the figures update. No morph, no replay of the entrance, the same with a fast or a slow answer, none with reduced motion |
| 5 | Changing between screens stays as it is: it does not animate the charts again |
| 6 | Two stages are compared average against average, and the screen says so |

## 3. Decisions of this design

| # | Decision | Why |
|---|---|---|
| D1 | "Cerrar sesión" leaves Ajustes | One place for it, and it is no longer at the end of the longest screen |
| D2 | The theme lives only in the menu, not in Ajustes too | Same reason |
| D3 | The summary comes from a new `GET /data`, next to the existing `DELETE /data` | It counts exactly what that route deletes. `GET /sources` answers another question: whether each source is up to date |
| D4 | The summary is asked for each time the menu opens, not when the app starts | It is rarely opened, and this way it is never old |
| D5 | The theme is stored in the API and copied to the browser | The API makes it follow the user; the copy paints the first frame right |
| D6 | "Inicio → fin" comes inside `GET /report` | The alternative is two more requests per comparison, which can fail or arrive separately |
| D7 | While a new period loads, the previous content **stays on the screen**, instead of the skeleton | A crossfade needs the old content. This changes the M7 rule that a new period starts from the skeleton |
| D8 | The crossfade lasts 220 ms, with the app's curve | Inside the approved range |
| D9 | A theme that could not be saved wins over the API's until it is saved | Otherwise the next reload would silently undo it |

## 4. Approaches considered

**Profile:** three boards. (A) A short menu plus a "Tus datos" screen: smaller menu, one more screen. (B) A menu with the summary inside: everything at once, covers more of the screen. (C) A profile screen without a menu: simplest to build, but a second Ajustes, with sign out below the fold on a phone. **Itzli chose B.**

**Informe:** three boards. (A) Cards per group: every metric weighs the same, longer on a phone (about two and a half screens). (B) Four headline figures and compact groups: shorter and closer to Inicio, but it ranks the metrics for the user and keeps a small table. (C) A bar per row with the relative change: on one honest scale, the changes of body weight are almost invisible next to those of weekly sessions. **Itzli chose A.**

**Crossfade:** (a) The View Transitions API, as the section change already does: the browser fades two pictures, and the old and new charts are never in the page at the same time. (b) Both contents in the page, one over the other, faded with CSS: it duplicates ids, labels and charts for 220 ms. **This design proposes (a).** Without support for it, the content changes with no fade.

## 5. Profile menu

### 5.1 The button

- **Desktop (from `lg`):** at the bottom of the sidebar, over a dividing line: a circle with the first letter of the email in upper case, and the email. A long email is cut with an ellipsis.
- **Phone:** the same circle at the top right, with a 44 px touch target, after the date. The button takes room from the date, so on a phone with a session the weekday is always short, "Mar 22 de diciembre"; below 360 px the month is too, "Mar 22 dic". Checked with the longest date of the year, not with today's. A screen reader still gets the full one.
- It exists only with a session. Its accessible name is "Tu perfil" plus the email.

### 5.2 The menu

A popover over the button on desktop, and a sheet from the bottom on a phone. From top to bottom:

1. The circle, the email and "Datos desde el 6 de octubre de 2025", the earliest first day of the three sources.
2. One row per source: name, what it stores, first and last day, and how much.

   | Source | What it stores | Count |
   |---|---|---|
   | Salud | Actividad, sueño, corazón y peso | days |
   | Hevy | Entrenos con sus series | workouts |
   | Báscula | Composición corporal | weigh-ins |

3. The link "Administrar o borrar en Ajustes", which closes the menu.
4. "Tema": Claro, Oscuro, Sistema.
5. "Cerrar sesión". It does what it does today, without asking for confirmation.

It closes with Escape, a tap outside, or a change of screen, and the focus goes back to the button. The sheet also closes by dragging only if the shadcn component brings it; the handle is not drawn if it does not. In a low window the menu scrolls inside.

### 5.3 States of the summary

| State | What shows |
|---|---|
| Loading | Skeleton rows of the same height |
| Error | "No se pudieron cargar tus datos" and "Reintentar", without the "Datos desde" line |
| A source without data | "Aún no hay datos" in place of its dates and count |
| No data at all | The three rows as above, without the "Datos desde" line |

**The theme and "Cerrar sesión" work in every state.**

## 6. Theme

- Three values, those the API already stores in `GET` and `PUT /settings`: `light`, `dark`, `system`. `system` keeps following the device while the app is open.
- **Choosing one** applies it at once, copies it to the browser and saves it. If saving fails, the theme stays on this device, the copy is marked as not saved, and the menu says "No se pudo guardar. Se aplicó solo en este dispositivo."
- **On opening the app,** the copy of the browser decides the first frame, before anything is painted. With a session, the value of the API then wins and refreshes the copy, **unless the copy is marked as not saved**: then the copy wins and is saved again, so a reload never undoes a choice. A failure reading it keeps the copy. An answer that arrives after the user chose a theme does not undo the choice.
- **Without a copy,** it follows the system, as today. Signing out keeps the copy: it says nothing about the user's health, and the login does not change color.
- `color-scheme` follows the theme too, so scrollbars and native controls match.

## 7. Informe

### 7.1 The cards

Four cards, in today's order: Cuerpo, Actividad, Condición física, Entrenos por semana.

- **Phone:** one column. In each row the name and "Antes 75.4 kg" at the left; the figure of now, large, and the change badge at the right.
- **Desktop:** Cuerpo takes the whole width, with its five metrics in columns. The other three go below, side by side and with equal height.
- The words and the numbers do not change: "+" or the real "−", "Igual" when it is 0, "puntos" for body fat, "Sin datos para comparar" in place of the figures.
- Badges are neutral. Nothing in them depends on the sign.
- **It is still read as a table.** Each card is a real table with its caption, its column headers (Dato, Antes, Ahora, Cambio) and each metric as the header of its row, even if none of that is drawn. The difference from today: four tables instead of one with four groups.

### 7.2 The three kinds of report

| Report | What is different |
|---|---|
| Two periods | The line "Antes: … Ahora: …" over the cards, as today |
| First week against last (Año, Todo, one stage) | A metric that uses other weeks says them under its name, as today |
| Two stages | The note about averages stays, and Cuerpo adds "Inicio → fin" (7.3) |

### 7.3 "Inicio → fin" of each stage

Between two stages, each metric of Cuerpo adds the first and the last week with data of each one: "Inicio → fin: antes 76.9 → 75.1, ahora 75.2 → 76.4". The card explains it once: "Cada cifra es el promedio de la etapa. Inicio → fin compara su primera y su última semana."

It answers what the averages hide: two stages with almost the same average can have gone in opposite directions.

- It uses rule 6.3 of the M7 design: the average of the first week with data and that of the last, which must be two different weeks.
- A stage with only one week with data has no "Inicio → fin", and its side is left out. Without either side, the line is not drawn.
- A metric that says "Sin datos para comparar" does not add it.

### 7.4 The stage picker

- A chosen name wraps to two lines instead of being cut. A longer one ends in an ellipsis on the second line. Both fields keep the same height. *Built:* the option "Primera semana de la misma etapa" can take up to four lines, so it is read whole with a larger font. The names of the stages keep two.
- The dates of a stage change with the choice, because the list of stages already has them. Its number of weeks comes with the report: until then its room is reserved and empty, so nothing below moves and the weeks of another stage never show under the new name.

### 7.5 States

The skeleton has the shape of the cards. Error, "Aún no tienes etapas" and the empty period keep their texts and actions.

## 8. Crossfade

It applies to Cuerpo, Actividad, Entrenos, Informe and Ejercicio, when the period, "Comparar", the stages or the dates change.

1. The choice is marked in the selector at once.
2. The previous content stays, marked as busy for a screen reader. If the answer takes more than 300 ms, it dims, so the old figures do not pass for the new ones. *Built:* the compared dates, and the lines under the title of Actividad, dim with it.
3. When the answer arrives, the old content fades out and the new one fades in, in 220 ms.

- Only opacity changes: nothing slides, grows or morphs, even if the heights differ.
- The entrance of the charts does not run again.
- Only the last choice counts. An answer to an earlier one is ignored.
- The compared dates next to the period selector change together with the figures they describe. The stage picker follows 7.4.
- **An error** replaces the content with today's error state. "Reintentar" starts from the skeleton.
- **The first load** of a screen still starts from the skeleton, with its entrance.
- With `prefers-reduced-motion: reduce` the content changes at once.
- The section change keeps its own 150 ms.
- *Built:* **with something open there is no fade.** While a dialog, a list or the profile menu is open, the content changes at once. In a fade, a press inside them would fall outside and close them. The same during a section change, so its own transition is not cut.
- *Built:* **a tap during the fade ends it and reaches its element.** The browser alone would lose it. One case is still lost: a mouse press that opens a list, because the list opens on the press and not on the click.

## 9. Small fixes

Each one was reproduced with today's code. The rules work for any data, not only for the sample that showed the problem.

| What is seen | Cause (`tonalli-web/src`) | Rule |
|---|---|---|
| "Ver informe" touches the period selector at 1280 | `components/PeriodBar.tsx`: the column has no gap | 12 px between them from `lg` |
| "Sin báscula" is wider than its hatched area in "Todo" | `charts/WeeklyLine.tsx`: it only checks that a name does not touch the one before | The name is written only if it fits inside its hatch |
| The weight line crosses "Donde sueles estar" on a phone in "Todo" | `charts/weekly-line-geometry.ts`: with no free place, the label takes the first one anyway | With no free place, this label is not written |
| The first two dates touch at 320 in "Todo" | Same file: always up to 4 dates, whatever the width | As many as fit, up to 4, with room between them. *Built:* every week has its date when all of them fit, as in 7 d; if they do not, a chart may name three |
| Cuerpo's skeleton is 16 px too wide at 320 | `screens/CuerpoScreen.tsx`: the grid column grows with its fixed-width blocks | The column never grows past the screen, and its two title blocks keep a gap. *Built:* only the column of the skeleton has the limit. With it, the loaded "Último análisis" had its figures cut at 320 |
| The back link of Informe starts to the right of the title | `screens/InformeScreen.tsx`: the button's own padding wins over the link's | Its arrow starts at the edge of the title |

**What two of them cost.** A label that is not written is still in the tooltip or in the description for a screen reader, and the card's sentence keeps explaining the band. In a simulation at 390 px with random data, "Donde sueles estar" had no free place in about 1 of 7 charts of 13 weeks, and in about 1 of 3 of 72 weeks. A short "Sin pesajes" gap loses its written name, and no sentence explains it; the hatch stays.

## 10. API

### 10.1 `GET /data`

```json
{
  "firstDay": "2025-10-06",
  "sources": [
    { "source": "health", "count": 300, "firstDay": "2025-10-06", "lastDay": "2026-12-15" },
    { "source": "hevy",   "count": 90, "firstDay": "2025-10-13", "lastDay": "2026-12-13" },
    { "source": "renpho", "count": 120, "firstDay": "2025-11-03", "lastDay": "2026-12-14" }
  ]
}
```

- Always the three sources, in this order. Without data, `count` is 0 and the days are `null`. The first `firstDay` is the earliest of the three.
- **health:** different days with at least one row in `daily_metric_values`, `body_measurements` or `sleep_nights`, or a workout whose origin is Health. A day in several tables counts once.
- **hevy:** workouts whose origin is Hevy and are not deleted.
- **renpho:** different `measured_at` in `renpho_measurements`.
- Days are those of Mexico City. It needs a session, and only counts the user's rows. It reads the clean tables, not `daily_summary`, which also has rows for days without data.

### 10.2 `GET /report`

Each metric gains `startEnd`, always present:

```json
{ "key": "weight", "before": 75.9, "now": 75.8, "change": -0.1,
  "startEnd": { "before": { "start": 76.9, "end": 75.1 }, "now": { "start": 75.2, "end": 76.4 } } }
```

It is `null` unless two stages are compared and the metric is one of the five of Cuerpo with `status: ok`. Each side is `null` without two different weeks with data. The figures are rounded like the rest, and come from the same function as "first week against last", so asking for one stage alone gives the same two.

### 10.3 Contract and order

Both are additions, so the live web keeps working. The API goes to production first, then the web with its regenerated contract. **There are no migrations.**

## 11. What gets tested

- **API, integration:** `GET /data` with a day present in several tables, a deleted Hevy workout, a workout near midnight, a user without data and another user's rows; after `DELETE /data` it answers zeros. `startEnd` equals the report of each stage alone.
- **Web, unit:** the four states of the menu; sign out and theme with the summary failing; the theme with and without a copy, a failed save, a late answer and a change of the system's; Informe in its three kinds, with every figure named for a screen reader; the crossfade with a slow answer, two quick choices, an error and reduced motion.
- **End to end (Playwright, local):** choose the dark theme, reload, and it is dark from the first frame; sign out from the menu; change the period without seeing the skeleton.
- **By hand:** the sheet on the iPhone, and the counts against SQL outside the repo.
- Every screen PR carries the four pairs of screenshots and the table of differences of the Horizonte 2 design (section 8).

## 12. Risks

| Risk | What we do |
|---|---|
| Old figures read as those of the new period while it loads | They dim after 300 ms, and the dates change with the figures |
| A redesign of Informe changes a figure without anyone noticing | The formats and the API's figures are not touched; the existing tests of the figures stay |
| The popover covers much of Inicio on desktop | Accepted by Itzli when he chose it |
| The transition blocks taps for 220 ms | Checked on the iPhone with quick taps on the selector; the last one must win. *Built:* the browser did lose those taps, so section 8 has a rule for them. It was checked in Chromium and WebKit, and used by hand on an iPhone |

## 13. What changes in other documents

**In the PRs of the plan:** Horizonte 2 design, section 7 (the crossfade, and when the sequence does not run); M7 design, 7 and 8.3 (Informe and `startEnd`); tech spec, routes (`GET /data`).

**When the round closes:** roadmap, both READMEs, and the learning note.

## 14. Reference boards

Private images, in both themes unless noted. No screen is coded without its reference (Horizonte 2 design, section 8).

| Board | States and widths |
|---|---|
| `perfil-B` | Open at 390 and 1280; loading, error and no data at 390 and 1280; open and closed at 320; low window at 1280 |
| `perfil-correo-largo` | 390 and 1280 |
| `informe-A` | `periodos` and `etapas` at 320, 375 (light), 390 and 1280; `todo`, `cargando`, `etapas-cargando`, `sin-etapas` and `error` at 390 and 1280; `nombre-largo` at 320 and 390 |
| `cuerpo-detalles` | Before and after of section 9 |

**Not drawn:** the message of a theme that could not be saved, and the dimmed content of a slow answer. Itzli sees both in the screenshots of their PRs.

## 15. Left to the builder

The components and files, how the fade is wired to the data hook, the exact sizes (from the boards), and how the first frame gets its theme. New pieces are shadcn components with the Obsidiana preset.
