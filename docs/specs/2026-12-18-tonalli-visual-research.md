# Tonalli: visual research

Date: 2026-12-18 · Status: direction chosen (A Horizon, light and dark) · Based on: PRD v1.1 (`2026-12-18-tonalli-prd-v1.md`)

This document gathers what was learned from references and tools before drawing wireframes. It ends with three visual directions to choose one from, and then records the decision, wireframes and mockups.

Tools used: frontend-design (direction and anti-patterns of generated design), dataviz (the form of each chart and color validation) and ui-ux-pro-max (UX guidelines and chart recommendations).

User-facing text in the app is Spanish, so quoted UI copy below stays in Spanish with an English gloss.

## 1. What is already fixed (Código Obsidiana)

Tonalli lives on `tonalli.codigo-obsidiana.dev` and uses `@codigo-obsidiana/design-tokens` (obsidiana brand). That fixes:

| Piece | Value |
|---|---|
| Site typography | Fraunces (headings), Inter (text), JetBrains Mono (code). The tokens package says Playfair Display for headings, but the site uses Fraunces: Tonalli follows the site |
| Primary | Electric blue `oklch(72.6% 0.21 245)` ≈ `#00aeff` |
| Accent | Coral `oklch(70.3% 0.16 35)` ≈ `#f27557` (also the error color) |
| Bases | Bluish gray: light `#f3f9ff` / `#e5efff`, dark `#181b22` / `#303745` |
| States | Success green `#1cb657`, warning amber `#f3ba25`, error coral |
| Shape | Box radius 1rem, field radius 0.5rem, 1px border |
| Modes | Light (the site's default) and dark |

What is **left open** for Tonalli: default mode, surface treatment, how Fraunces is used, density, chart language and the one memorable element.

## 2. Key finding: the brand colors do not work as-is for charts

The dataviz validator tested blue, coral, green and amber as a series palette (for example, workout types):

- **Green against coral:** a difference of 4.0 under deuteranopia (minimum acceptable: 8). A person with the most common color blindness cannot tell them apart.
- **Amber:** too light (L 0.82) and a 1.67:1 contrast on the light background.
- **All of them in light mode:** under 3:1 against the background.

**Proposed chart palette**, the same brand hues with adjusted lightness. It passes all six tests in both modes (minimum color-blind separation: 12.3):

| Order | Hue | Light | Dark |
|---|---|---|---|
| 1 | Blue (245) | `#0077c2` | `#2b99e7` |
| 2 | Coral (35) | `#d45b3d` | `#e57255` |
| 3 | Teal (190) | `#00958f` | `#30b4ad` |
| 4 | Amber (80) | `#b88000` | `#cb9317` |
| 5 | Violet (300) | `#794db6` | `#9b74d9` |

Rules that come with it (dataviz):
- Color follows the entity: "strength" is always the same color, even when the filter changes.
- State colors (good, attention, alert) are not reused as series; they always come with an icon and text.
- That is why coral, which is also the brand's error color, is used for series only when there is no state in the same view. The weight limit alert uses text and an icon, not color alone.

## 3. References

| Reference | What we take | What we do not |
|---|---|---|
| **Darkmoon** (Awwwards, honorable mention Oct 2026) | Night-blue background with a single rim light (the planet's horizon) that adds depth without decorating; translucent panels over the background; orbital rings as structure; large, wide type in the headline | 3D, video and WebGL: heavy on an iPhone and they add nothing to reading data |
| **Bevel** (health app, Apple Watch App of the Year) | Each metric against **your shaded normal range**, not just a line; a big number with its range; a plain-language sentence below the data | Circular progress rings everywhere: they are Apple Fitness's language and look generic |
| **Gentler Streak** | The tone: no guilt or punishment, "consistency over perfection". Applies directly to the weight limit alert and to weeks without training | The mascot illustrations |
| **Hevy** (already in use) | The exercise detail: list of sets and the progression chart already familiar | Copying it: Tonalli crosses data Hevy does not have |

What ui-ux-pro-max proposed on its own for a "health and fitness app" was energetic orange, Barlow Condensed and success green: the generic gym style. Discarded: there is already a brand and that is not the tone.

## 4. Form decisions per view (dataviz)

| View | Form | Why |
|---|---|---|
| Home indicators | Figure block: value, change and a minimal trend line | It is a current number with its trend, not a chart |
| Weekly weight and body fat | Line with a **range band** and the weight limit line labeled with text; stages as a row of bands under the axis *(changed 2026-12-21 in M7, before: background bands)* | A trend against a limit; Bevel's pattern. Under the axis, the bands never cover the line |
| Daily energy | Bars (active) plus line (7-day average of the total) **on the same axis** (both are kcal) | Never two axes |
| Steps and sleep against a goal | Bars with a goal line; on Home, a meter against the goal | A ratio against a limit = meter, not a donut |
| Fitness (VO2max, HR, HRV) | **Small multiples**, one per metric | Different scales: never in a single chart |
| Workouts per month and type | Three rows of bars with one scale *(changed 2026-12-21, before: stacked bars)* | Each type can be compared between months |
| Volume per muscle group | Sorted horizontal bars, a single hue | Comparing magnitudes, not identities |
| Comparing periods | Before-and-after pairs per indicator (dumbbell), or the figure with its change | Before against after, per thing |
| Exercise progression | Estimated 1RM line with records marked | A trend with events |

Also, in all of them: tooltip on tap, a table as an alternative, nothing distinguished by color alone, one axis per chart.

## 5. Interface guidelines that apply (ui-ux-pro-max)

- Bottom bar with at most 5 sections (Tonalli has exactly 5).
- Touch targets of at least 44 × 44 px with 8 px of spacing.
- 16 px base text; nothing under 12 px.
- Loading, empty and error look different; never a blank screen.
- Respect the system's "reduce motion".
- Respect the iPhone's safe areas (notch and home bar) in installed mode.

## 6. Anti-patterns to avoid (frontend-design)

AI-generated design falls into recognizable defaults. The most tempting ones here:
- **Identical cards for everything:** the same radius, shadow and size for every metric. Hierarchy should come from the content: weight does not weigh the same as sleep.
- **Near-black background with a single neon accent.** Darkmoon comes close; Tonalli's version uses the brand's bluish-gray bases, not black.
- **Uppercase letter-spaced labels above every heading**, figures in monospace to look technical, and "→" arrows stuck to buttons.
- **Progress rings for everything:** they are Apple's language; here only where the form calls for it.
- **Entrance animations on every section.** A single moment of motion, if any. *(Superseded 2026-12-21 by the motion spec in `2026-12-21-horizonte-2-design.md`, section 7: one sequence per screen.)*

## 7. Three visual directions

All three use the same tokens. They change the default mode, the surface, the use of Fraunces and the memorable element.

### A. Horizon
From Darkmoon. **Dark by default.** The Home background has a single curve of light, like a horizon, and its height says something real: where you are against the weight limit. Translucent panels on top. Large figures in Fraunces.
- Pros: the most memorable; very much in Darkmoon's family.
- Cons: dark all the time is tiring in the morning; the curve has to be data, not decoration.

### B. Logbook
A lab notebook. **Light by default**, dense, almost no cards: sections separated by space and thin rules. Bevel-style shaded ranges. Fraunces only on dates and each section's title; numbers in Inter with tabular figures.
- Pros: the most legible and fastest to read on the phone; ages well.
- Cons: the least striking; depends on very careful typography and spacing.

### C. Day count
From the name: in the Mexica calendar, *tonalli* also means "day". The visual unit is the day. Home opens with a **strip of the last 28 days**, one cell per day with weight, sleep and workout, and every view can be seen as that grid of days. Light by default, with a dark mode.
- Pros: grows from the project's name without falling into frets or "pre-Hispanic" ornament; shows consistency at a glance.
- Cons: the day grid is one more view to design and test on a small screen.

**Recommendation:** C as the structure, with B's surface treatment, and A as the dark mode (night-blue background with the horizon light only on Home). That way the memorable element is the strip of days, which is data, and Darkmoon's night is for when you open the app at night.

## 8. Decision (2026-12-18)

Itzli chose **A. Horizon**: he prefers its structure because it is cleaner, with fewer elements and less saturated. B and C were discarded, and with them the recommendation to mix them.

- **Home structure:** date at the top, the big figure in Fraunces under the horizon curve with the weight limit line, the summary sentence and four panels. Few elements; the curve is the only ornament and has to be data.
- **Light and dark themes, both required.** They share the same structure; only the tokens (`obsidiana-light` and `obsidiana-dark`) and each mode's chart palette (section 2) change. By default it follows the system preference; a fixed one can be set in Settings.
- **Light version:** background `#f3f9ff`, curve in `#0077c2`, limit line in a dark coral `#b0391b` so it passes contrast on light, white translucent panels with a `#d4d8de` border.
- **Pending for the wireframes:** in the sketch the curve crosses behind the big figure. Decide whether the curve sits below the figure or crosses it on purpose, and define how its height moves with weight.
- What is kept from B: the weight chart with a shaded range, as a card on Home and on Body. The day grid is out of v1.

Canvas with the directions: https://claude.ai/artifact/BLThx2e3xTXCaop8LrXavy (private to Itzli).

## 9. Mobile wireframes (2026-12-18, approved)

> **Superseded in part (2026-12-21):** the layout of Home and Activity is now in `2026-12-21-horizonte-2-design.md`. Body, Workouts, Exercise, Settings and Login also have an approved Horizonte 2 reference (section 10 of that document).

In the same canvas, page "Wireframes móvil". No color on purpose; the bottom bar and workout links work in prototype mode.

- **Six screens:** Home, Body, Activity, Workouts, Exercise (detail, reached from a workout) and Settings.
- **Home:** the curve no longer crosses the figure. It goes below it; the distance between its peak and the dashed limit line is the margin, labeled (UI text: "1.7 kg de margen", "1.7 kg of margin"). At the top, only when they apply: the stale-source mark (links to Settings) and the weight limit alert. Below the sentence, a two-column card with the last 12 weeks of weight, taken from Logbook (line, shaded usual range, weight limit line and current point); the whole card links to Body (Itzli's request, 2026-12-18). Then five panels: body fat, energy, sleep and steps with a meter, strength sessions full width.
- **Period:** the same control on Body, Activity, Workouts and Exercise: 7 d, 30 d, 90 d, Year, All and a calendar button for a custom range. *(Changed 2026-12-21 in M7, before: "Compare with…" below.)* A "Comparar" switch compares the period with the one before it, and "Ver informe" opens the report of all the indicators, by periods or by stages.
- **Body:** period figures against the previous one, weekly weight with usual range, limit and the stages in a row under the axis, weekly body fat and the scale list with the date of the last upload.
- **Activity:** energy (bars plus line, one axis), steps with a reference, sleep with a goal, fitness in three small charts and the 14-day table that scrolls inside its box.
- **Workouts:** workouts per month, stacked with a total, volume per muscle group in horizontal bars, and a workout list with the label "Hevy y reloj" ("Hevy and watch") when they were merged; opening one shows its exercises.
- **Settings:** sources with status, editable goals, stages, theme System/Light/Dark, data deletion with a typed confirmation and sign out.

Approved by Itzli on 2026-12-18. An example screen, "Huecos de datos" ("Data gaps"), was added later with the rules from the PRD v1.2 'Data gaps' section.

## 9b. Desktop wireframes (2026-12-18, approved)

> **Superseded in part (2026-12-21):** same as section 9, for Home and Activity.

Canvas page "Wireframes escritorio", at 1280 px, the same 6 screens.

- **Navigation:** a 224 px sidebar instead of the bottom bar. The stale-source mark lives at the foot of the sidebar.
- **Period:** moves up to each screen's header, to the right of the title.
- **Home:** figure with horizon and sentence on the left (5 of 12), weight card on the right (7 of 12), and the five indicators in a single row.
- **Body:** weight and body fat on the left (8 of 12); figures against the previous period and the scale on the right.
- **Activity:** charts two by two; the 14-day table fits entirely.
- **Workouts:** list and detail side by side (pick a workout and see its exercises), instead of rows that expand.
- **Exercise:** large progression with the three records beside it; tonnage full width.
- **Settings:** two columns.

**Itzli's general rule (2026-12-18):** every row with two or more cards side by side (indicators, charts, lists) has the same height for all its cards: that of the tallest. Applies on mobile and desktop, on every screen. In CSS: the row is a grid with `align-items: stretch` (the default); never `start`.

## 9c. Mockups (2026-12-18, approved)

> **Superseded in part (2026-12-21) by `2026-12-21-horizonte-2-design.md`:** the layout of Home (weight card, indicator cards) and the margin marker, with its line and pill. That line was in the mockup's code but was never painted, so the approved image did not have it. **Still valid:** the color tokens, the type and the accessibility rules below.

Canvas page "Mockups": Home and Body on mobile, and Home on desktop, each in light and dark, with made-up data.

**Tokens used** (from `@codigo-obsidiana/design-tokens`; derived ones are marked):

| Use | Light | Dark |
|---|---|---|
| Page | base-200 `#e5efff` | base-100 `#181b22` |
| Cards | base-100 `#f3f9ff` | base-200 at 55% over the page, `#262b35` (derived) |
| Text | base-content `#151619` | base-content `#cbced2` |
| Secondary text | muted `#606266` | muted `#acaeb2` |
| Links and active menu | primary text `#0267a3` | primary text `#57b5ff` |
| Chart series | `#0077c2` (validated palette) | `#2b99e7` |
| Weight limit line | accent text `#b0391b` | accent text `#ff9074` |
| Stale source | warning text `#7d5d01` on `#fbefc9` (derived background) | warning `#f3ba25` on `#3a3220` (derived background) |
| Borders and tracks | `#c9d6ea`, `#dce8fa` (derived) | `#353c4b` (derived), base-200 `#303745` |

Card radius 1rem (box), field radius 0.5rem (field). Fraunces only on the big figure, the wordmark and screen titles; everything else in Inter with tabular figures.

**Accessibility:** contrast computed for every text and background pair. All text passes 4.5:1 in both themes; the minimum is 4.78 (secondary gray on the active menu in light). The series line passes 3:1 against its background (4.1 to 5.6). The limit is distinguished by color, dashes and text. The meter carries `role="meter"`. 44 px touch targets.

**Itzli's changes on approval:**
- The dashed limit line runs edge to edge, but its text keeps the screen margin (24 px on mobile; aligned to the column on desktop). Rule: no text touching the screen edge.
- The margin marker is no longer a gray rule: it is now a stroke that goes from the limit's coral to the series blue, with a coral dot on the limit, a blue dot with a halo at the curve's peak, and the figure in a pill (UI text: "**1.7 kg** de margen") on the card color.

**Self-critique:**
- The memorable thing is one thing: the horizon with its glow, only on Home. It is the app's only gradient; no other screen uses it.
- On mobile, the weight limit line appears twice in a row (horizon and weight card). Accepted because they say different things (today and the trend), but if it feels repetitive, the card can drop the "Límite" ("Limit") text and keep only the line.
- Changes are written in words (UI text: "0.3 menos en 4 semanas", "0.3 less in 4 weeks") instead of a sign and an arrow: they read better and do not suggest good or bad through color.
- In dark mode the cards are translucent base-200 so they do not look gray; that value needs confirming on a real phone.

## 10. What comes next

1. ~~Choose a direction.~~ Done: A Horizon, light and dark.
2. ~~Low-fidelity wireframes of the screens with that direction.~~ Done: mobile and desktop (sections 9 and 9b).
3. ~~Mockups with real tokens; critique and accessibility review before approval.~~ Done (section 9c).

## Sources

- Darkmoon on Awwwards: https://www.awwwards.com/sites/darkmoon-ai-pentest-platform and https://dark-moon.org/
- Bevel: https://www.bevel.health/
- Gentler Streak: https://gentlerstories.com/gentlerstreak
- Chrome on iOS and the home screen: https://9to5mac.com/2023/07/14/google-chrome-web-apps-ios/
