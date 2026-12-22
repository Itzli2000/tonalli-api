# Horizonte 2: the design of Inicio and Actividad

Date: 2026-12-21. Status: approved by Itzli; Inicio, Actividad, the navigation, Cuerpo, Entrenos and Ejercicio are live since 2026-12-21; Ajustes and Login are not built in this design yet. Parent documents: visual research (`2026-12-18-tonalli-visual-research.md`), M6a design (`2026-12-20-m6a-design.md`), tech spec (section 12). Build order: M6a plan, Task 10.

**All data in the images is made up**, the weight limit included. The images show the final state, without motion, at twice their size in pixels. UI text is quoted in Spanish, as it appears in the app.

## 1. What changed and why

An audit compared the approved mockups with what was built. The structure held; the horizon did not.

| Before | Problem | Now |
|---|---|---|
| The horizon was a fixed curve; only its height meant something | It spent 120 px on one number, and the trend was further down the page | The horizon **is** the weekly weight of the last 12 weeks, under the limit |
| A line joined the limit to the curve | Itzli approved a screen without it (section 2) | No line. The margin is text in the gap |
| Inicio also had a weight card with 12 weeks | It repeated what the horizon now shows | Removed from Inicio |
| Five identical indicator cards | Listed as an anti-pattern in the visual research (section 6) and approved anyway | Rows without boxes, sleep and steps first |
| Custom banner, meter and cards | A redesign would have to touch each one | shadcn components with the Obsidiana preset (section 5) |
| Motion: "a single moment, if any" | Nothing was defined | A motion spec (section 7) |

The visual world does not change: same direction (A, Horizon), same color tokens and same type.

## 2. Why the old line reached production

The mockup's **code** had a line from the limit to the curve, but the browser never painted it. Its color was a gradient measured against the shape's own box (`objectBoundingBox`), and a vertical line has a box with no width, so there was nothing to measure and nothing was drawn. Itzli approved the picture he saw, without a line.

When the screen was built, that fault was "fixed" with a gradient in pixels, and the line appeared. The mockup's code was treated as the approved thing, and its image was not checked. Section 8 is the answer to that.

## 3. Inicio

| 390 px, light | 390 px, dark |
|---|---|
| ![Inicio on mobile, light theme](assets/horizonte-2/inicio-390-claro.png) | ![Inicio on mobile, dark theme](assets/horizonte-2/inicio-390-oscuro.png) |

![Inicio at 1280 px, light theme](assets/horizonte-2/inicio-1280-claro.png)

![Inicio at 1280 px, dark theme](assets/horizonte-2/inicio-1280-oscuro.png)

- **Horizon:** the real 12-week series, edge to edge, with its glow below. The dashed coral line is the limit; its text keeps the screen margin. The first value is written under the start of the line and the last week carries the dot.
- **Margin:** "**1.9 kg** de margen", written in the gap between the limit and the last point. No line, no pill.
- **Reading a week:** hover or touch shows a vertical guide and a label with the week and its value.
- **Indicators:** rows separated by thin rules, in this order: Sueño, Pasos, Grasa, Gasto diario, Fuerza este mes. Sleep and steps have a meter where the full bar is the goal. At 1280 px the five sit in one row, separated by vertical rules.
- **Desktop:** the figure on the left and the summary sentence on the right; the horizon takes the full width below them.
- **Navigation:** sections that do not exist yet are dimmed, without "Próximamente". *Since M6b every section exists, so none is dimmed.*

### Edge cases

| Two gap weeks | Above the limit |
|---|---|
| ![Inicio with two weeks without weigh-ins](assets/horizonte-2/inicio-390-sin-pesajes.png) | ![Inicio with the weight above the limit](assets/horizonte-2/inicio-390-arriba-del-limite.png) |

| Fewer than 3 weeks of data | Small margin |
|---|---|
| ![Inicio with only two weeks of data](assets/horizonte-2/inicio-390-pocos-datos.png) | ![Inicio with a margin of half a kilo](assets/horizonte-2/inicio-390-margen-chico.png) |

- **Weeks without weigh-ins:** the line breaks and the gap is hatched, with "Sin pesajes" inside and the dates in a note under the chart.
- **Above the limit:** the limit line moves down and the weight crosses it. Nothing is painted red. The text says "**0.4 kg** arriba del límite" under the limit line, and an `Alert` goes above the figure.
- **Fewer than 3 weeks:** the line sits in its real place, on the right; the rest is hatched with "Aún sin pesajes". Indicators without history say "Sin datos para comparar".
- **Small margin:** when the gap is under 36 px, the margin text moves up to the line of the limit's label, on the right. With a margin of 0 it says "En el límite".

![Inicio at 1280 px with the weight above the limit](assets/horizonte-2/inicio-1280-arriba-del-limite.png)

## 4. Actividad

| 390 px, light | 390 px, dark |
|---|---|
| ![Actividad on mobile, light theme](assets/horizonte-2/actividad-390-claro.png) | ![Actividad on mobile, dark theme](assets/horizonte-2/actividad-390-oscuro.png) |

![Actividad at 1280 px, light theme](assets/horizonte-2/actividad-1280-claro.png)

![Actividad at 1280 px, dark theme](assets/horizonte-2/actividad-1280-oscuro.png)

- **Headlines:** the latest 7-day average in the three daily charts; the current month in fitness, with the first month as the reference ("41.2 en enero"). No period selector (M7).
- **No legends.** "Total", "Promedio" and the goal are named on their own mark.
- **The goal is a thin, solid gray line.** The dashed coral line is only for the weight limit.
- **A vertical scale** in the three daily charts, with one to three reference lines.
- **Weekly bars, then daily bars:** 90 daily bars become 9 weekly ones for the older days and 27 daily ones for the recent days. The line under the title says so.
- **Watch gaps are explained once**, under the title. Each card names only the gaps that are its own.
- **Reading a bar:** hover or touch shows a guide and a label with the date, the value and the average.
- **Fitness by month is one card** with three small charts, instead of three equal cards.
- **Last 14 days:** a table, newest day first. A missing value says "Sin datos" and a day without the watch says "Sin datos del reloj". On mobile it scrolls sideways inside its card.

## 5. Components

**Rule (Itzli, 2026-12-21):** use shadcn components with the Obsidiana preset, with their default classes, and write as little custom UI as possible. A future redesign should then be a change of preset and `tonalli-theme.css`. The preset's cyan `default` button stays.

| Piece | shadcn component | Status in `tonalli-web` |
|---|---|---|
| Actividad cards | `Card` and its parts, with the figure in `CardAction` | Already there |
| Buttons | `Button`: `default` for the main action, `outline` for the rest | Already there |
| Stale source, above the limit | `Alert` | To add; replaces `StaleSourceBanner` |
| Sleep and steps meters | `Progress` | To add; replaces the meter in `IndicatorCard` |
| Indicator rows | `Item` and its parts | To add; replaces `IndicatorCard` |
| 14-day table | `Table` | To add |
| No data and loading | `Empty`, `Skeleton` | To add |
| Desktop sidebar | `Sidebar` | To add; replaces half of `Navigation` |
| Horizon, bars and monthly lines | `Chart` (Recharts) with `ChartTooltip` | To add; replaces visx (section 6) |

**Accepted custom pieces:** the mobile bottom bar (shadcn has none; built with `Button` `ghost`), the tokens in `tonalli-theme.css`, and small pieces inside Recharts (hatched gaps, margin text).

**Given up:** `Progress` has no goal mark. The full bar is the goal, so a value above the goal looks the same as reaching it; the figure tells them apart. This replaces the tech spec's rule that a meter above 100% keeps its goal mark.

## 6. Charts: shadcn `Chart` instead of visx

Itzli decided to move the charts to shadcn's `Chart`, which is built on Recharts, so that they follow the same rule as the other components. **It is not proven in code yet.** The tech spec (13.4) had discarded Recharts because the horizon, the hatched gaps and the annotations fight its closed components. That risk is still there, so the first web PR builds the horizon and proves three things before anything else moves:

1. the hatched gaps, with the line broken across them;
2. the margin text in the gap, including the small-margin and above-the-limit cases;
3. the left-to-right draw of the line and its glow.

If one of them fails, the decision goes back to Itzli before removing visx.

## 7. Motion

**One sequence per screen, the first time its data arrives, in under 1 second. Nothing else moves on its own.** Movement that answers an action (reading a point, changing section or period) is allowed. This replaces "a single moment of motion, if any".

One curve for everything: `cubic-bezier(.22, 1, .36, 1)`, with no bounce.

| What moves | How | Duration | Starts at |
|---|---|---|---|
| Horizon | The line and its glow are drawn from left to right | 800 ms | 0 ms |
| Horizon's dot and margin text | Fade in | 200 ms | 700 ms |
| Meters | The fill grows from 0 to its value | 500 ms | 300 ms |
| Daily bars (Actividad) | Grow from the base, sweeping from left to right | 400 ms | 0 ms |
| Average line (Actividad) | Drawn from left to right | 600 ms | 300 ms |
| Section change | Cross-fade with the View Transitions API, no sliding | 150 ms | on tap |
| Period, "Comparar", stages or dates change | Crossfade from the old content to the new, only opacity | 220 ms | on arrival |
| A value that changes on reload | The mark goes from the old value to the new one | 250 ms | on arrival |
| Reading a point | Guide and label | none | on hover or touch |

The approved spec also gives times for a separate weight line (700 ms, from 150 ms) and its last point (150 ms, from 800 ms). Inicio no longer has that chart; Cuerpo uses them.

**The period crossfade** (`2026-12-22-polish-design.md`, section 8) uses the same curve. The old content stays until the answer arrives, and dims if that takes more than 300 ms (with reduced motion, in one step). The new content comes in at once, with no fade, with `prefers-reduced-motion: reduce`, during a section change, while a dialog, a list or the profile menu is open, and in a browser without View Transitions. An error also replaces the content with no fade. A tap during the fade ends it and reaches its element; a press that acts before the tap ends, such as a mouse opening a list, is still lost.

**The sequence does not run:**

- with `prefers-reduced-motion: reduce`: everything is in its final state, and the section and period changes have no fade;
- when returning to a screen already seen since the page loaded. Reloading the page plays it again (decided by Itzli on 2026-12-21);
- when the data reloads without reloading the page, or the period changes;
- in charts below the fold on arrival, which are already drawn (on mobile, only the first Actividad card moves);
- in the empty and error states. The loading skeleton does not pulse.

## 8. Process for every screen PR

**The image of a mockup is what gets approved, not its code.** Every PR that builds or changes a screen carries:

1. **Four pairs of screenshots**, reference next to built: 390 and 1280 px, each in light and dark.
2. **A table of differences**, each one marked as decided or pending.

The built screenshots use made-up data. A screen without an approved reference is not coded.

## 9. Known defects of the images, solved in the build

They are in the approved Actividad images. Do not copy them.

- **Pasos and Sueño:** the goal and scale labels ("Meta 10,000", "5,000", "Meta 7 h", "4 h") sit on top of the bars, and in Pasos the average line crosses the goal label. *Built:* the scale and the goal have their own column at the left of the chart.
- **Last 14 days on mobile:** the table is cut at the right edge, in the middle of the "Ejercicio" column. *Built:* the day column stays in place and the edges fade while there is more to see.

## 10. The other screens

Itzli approved the images of Cuerpo, Entrenos, Ejercicio, Ajustes and Login on 2026-12-21. With them, Horizonte 2 is the reference for the whole app. They are **not part of this round**, which covers Inicio, Actividad and the navigation; each one is built in its own milestone. Cuerpo, Entrenos and Ejercicio were built in M6b (`2026-12-21-m6b-design.md`). The images are not in this repo yet.

What they add:

- **New shadcn components:** `Badge`, `Field`, `ToggleGroup`, `Switch` and `Accordion`.
- **Data the API does not have yet:** the list of sources, stages, the number of weeks before the alert, the theme choice in the web, deleting the data, and the scale data of Cuerpo.

Still without a reference, so not to be coded without one:

- The loading, error and empty states of Ajustes and Login (the ones of the other three are in the M6b design, section 6), the "Comparar" switch turned on, and the dialog that deletes the data.
- **States of Inicio and Actividad:** stale source, no limit set, loading, error, and Actividad without data have no image. They are built with the shadcn components and shown in the pull requests of tonalli-web.
- The edge cases of Inicio are drawn in light only, and only "above the limit" at 1280 px.

## 11. Decisions on the open points

Itzli decided these on 2026-12-21.

1. **The alert above the limit and its sentence wait for M8**, when the API sends the data. Until then the horizon still shows the weight crossing the limit, with its text.
2. **The API groups the older days of Actividad by week**, because the web never computes averages. It goes in one small API PR before the Actividad screen.
3. **The API also sends the counts under the charts** ("38 de 80 días llegaron a la meta"), in the same PR.
4. **Two texts of the few-data case are left out** until they can be true: "Promedio de 9 días" (the API does not send the number of days) and "Sube un CSV de tu báscula en Ajustes" (the upload arrives in M8).
5. **`Skeleton` does not pulse.** This is an exception to the rule of keeping shadcn's default classes: the motion spec wins.
6. **Weeks with fewer than 3 weigh-ins** (`lowConfidence`) keep a hollow dot in the horizon, as in the old weight card. The approved images do not show it.

7. **The usual range is the middle half of the weeks** *(decided with M6b)*. Before, it went from the lowest to the highest week, so the band always covered the whole line. Only Cuerpo draws it (`2026-12-21-m6b-design.md`, decision 4).
