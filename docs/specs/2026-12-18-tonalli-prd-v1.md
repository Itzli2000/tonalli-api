# Tonalli version 1: PRD

| Field | Value |
|---|---|
| **Author** | Itzli Molina, with Claude |
| **Status** | Approved |
| **Version** | v1.10 |
| **Updated** | 2026-12-22 |
| **Reviewer** | Itzli Molina (product, frontend and backend) |

Related documents: design `docs/specs/2026-12-18-tonalli-design.md` (the data rules in section 7 are part of this PRD and are not repeated here), roadmap `docs/roadmap.md`. The how (tables, endpoints, authentication, deployment) goes in the tech spec, not here.

---

## TL;DR

My health and training data live in three apps that do not talk to each other (Health, Hevy and Renpho), and the only view that brings them together is a dashboard I built by hand from a 1 GB export. Tonalli is a personal web app that receives that data on its own, applies written rules and lets me explore it by period, stage and exercise from the iPhone. Building it is how I really learn backend and infrastructure: success means the app updates itself and I can explain every piece without help.

---

## Problem

### Context
- **Scattered data.** Weight and body fat go from Renpho to Health; steps, energy, sleep and fitness come from the Apple Watch; strength sets and weights live in Hevy. No app crosses, for example, training volume with the weight trend, or splits periods by stage (deficit, maintenance).
- **The manual dashboard does not scale.** "Progreso Fitness" was built by hand from the Health export of December 14, 2026. Updating it means exporting again, and it does not allow changing the period or drilling into detail.
- **Backend on autopilot.** At work the backend is written by Claude Code and I do not understand it well. Tonalli is the pretext to learn it end to end.

### Evidence (M1, 2026-12-18)
- History since September 2025 from the watch, and since April 2026 from Hevy.
- The full Health export weighs 1 GB; doing it by hand every time is not viable.
- Strength workouts arrive twice (Hevy writes them into Health) and there are up to two weigh-ins per day: without explicit rules, the numbers do not add up.

### Why now
I am in a maintenance stage after losing weight and I need to see the trend against my weight limit without building anything by hand. Also, data validation (M1) is closed and the design is ready.

---

## Goals and success metrics

### Goals
1. **Learn:** be able to explain without help how the data arrives, is stored, computed, served and deployed, and what happens when something fails.
2. **Automate:** the app stays up to date without manual exports (except the Renpho CSV).
3. **Understand my progress:** see any period or stage and compare them, from the phone.

### Metrics
| Metric | Baseline | Target | When |
|---|---|---|---|
| PRs whose comprehension questions Itzli answered before merging | 0 | 100% | All of version 1 |
| Production failures Itzli diagnoses before seeing Claude's proposal | 0 | 100% | All of version 1 |
| Unaided explanation of the architecture and the 4 data flows (Health, Hevy, Renpho, query) | No | Yes, written in the retrospective | End of M8 |
| Difference between Tonalli's indicators and the manual dashboard's, as of Dec 14, 2026 | Not compared | ≤ 1% or a written explanation of the difference | End of M6 |
| Days with the previous day's Health data available before 10:00 | Manual | ≥ 90% of days over 4 weeks | 4 weeks after M5 |
| Hevy workout visible in the app after finishing it | Manual | ≤ 2 h | From M4 |
| Manual exports per week | 1 full export per update | 0 (Renpho, monthly) | From M5 |
| App usage | Dashboard rarely viewed | ≥ 3 days per week | 4 weeks after M8 |
| Monthly infrastructure cost | 0 | ≤ 200 MXN | Always |

### Non-goals
- Anyone else using the app.
- Recommending doses, diets or medical decisions: the app alerts, it does not prescribe.

---

## Scope

### In
- Automatic intake from Health and Hevy, manual upload of the Renpho CSV, and a one-time import of the Health history since September 3, 2025 (weigh-ins since August 29, 2025).
- Everything the manual dashboard shows today (design, section 6).
- Period selector with comparison, stages, exercise detail, volume per muscle group, source status and weight limit alert.
- Single-user login, app installable on the iPhone home screen, and full data deletion.

### Out
- iPhone data from before the Apple Watch (2023 to August 2025): not comparable.
- Health metrics not listed in section 7 of the design (blood oxygen, respiratory rate, temperature, daylight, HRV RMSSD): version 2.
- Medications, symptoms, mood, cycle, ECG and sexual activity: never received.
- Notifications, weekly email summary, meal logging, route maps: version 2.
- AI, editing Hevy routines, discomfort log: version 3.
- Working offline and exporting data.

---

## Persona

**Itzli, the only user.** Strong frontend developer learning backend. Trains strength with Hevy, walks and does cardio with the Apple Watch, weighs in with Renpho twice a day and is in a weight maintenance stage.
- **Goal:** know whether things are going well (weight, composition, strength, fitness) and what changed between stages.
- **Pain:** three apps that do not connect and a dashboard that has to be rebuilt by hand.
- **Context:** quick checks on the iPhone (at the gym or in the morning after weighing in) and longer exploration on the computer.

---

## Functional requirements

There are five screens, in a bottom bar: **Home, Body, Activity, Workouts and Settings**. Their labels in the app are Spanish: *Inicio, Cuerpo, Actividad, Entrenos* and *Ajustes*.

### Must (version 1 does not ship without these)

**Access and data**
- [ ] Only the signed-in user sees data; there is no public sign-up and the user is created outside the app.
- [ ] Health data arrives on its own from the iPhone and Hevy data syncs on its own, including workouts edited or deleted in Hevy.
- [ ] The Health history since September 3, 2025 (weigh-ins since August 29, 2025) is imported once.
- [ ] The Renpho CSV is uploaded from Settings; uploading the same file twice duplicates nothing.
- [ ] Every rule in section 7 of the design is applied on the server, not on the screen.
- [ ] Goals (sleep 7 h, steps 10,000, weight limit, alert weeks) are edited in Settings.
- [ ] All health data can be deleted from Settings, with a typed confirmation.

**Period and comparison (in Body, Activity and Workouts)**
- [ ] Periods: 7 days, 30 days, 90 days (the default), this year, all time and custom range. The charts of Exercise follow the period too, without comparison; its records and the list of workouts do not.
- [ ] Comparison is off by default *(changed 2026-12-21, before: on)*. Turned on, each card shows before, now and change. 7, 30 and 90 days and a custom range compare their average with the one of the previous period; this year and all time compare their first week with data with the last one.
- [ ] Comparisons use complete weeks, Monday to Sunday: 90 days are 13 weeks and 30 days are 4. Workouts and sets are weekly averages.
- [ ] A report on its own screen, always one tap away from Body, Activity and Workouts, compares 13 metrics by period, or two stages, or a stage with its own first week *(changed 2026-12-21, before: a period could also be compared with another range or with a stage; changed 2026-12-22, before: 10 metrics)*. The three new ones are muscle mass, fat mass and visceral fat.
- [ ] The change is the difference of the two figures as shown, without red or green. Body fat changes in points.
- [ ] The chosen period is kept when switching screens.

**Home**
- [ ] The manual dashboard's 6 indicators, with their change and the same calculation window (design, section 6), and the summary sentence. The sentence is built from fixed rules, without AI.
- [ ] A "strength session" is a Hevy workout or an Apple Watch strength workout on a day without a Hevy one *(changed 2026-12-21, before: only until April 18, 2026)*. Cardio is never one. A Hevy workout and its copy in Health count once.
- [ ] The weight limit alert, when it applies, at the very top.
- [ ] A visible mark if any source is behind.

**Body**
- [ ] Weekly weight and body fat, with the weight limit line and the stages as bands with their name under the weight chart, all in one color *(changed 2026-12-21, before: colored bands)*.
- [ ] Renpho's extra metrics (visceral fat, water, muscle and bone mass, protein, BMR, metabolic age) with their latest date and their change since about 30 days before *(changed 2026-12-22, before: no change shown)*.

**Activity**
- [ ] Daily energy (bars for active calories and a 7-day moving average of the total), steps with a 7-day moving average and a 10,000 reference, sleep against the goal, and monthly fitness (VO2max, resting HR, HRV SDNN).
- [ ] The table of the last 14 days: active, basal, total, steps, exercise minutes and sleep.

**Workouts**
- [ ] Workouts per month and type, in three rows with one scale *(changed 2026-12-21, before: stacked)*, and a list of workouts with their detail. A Hevy workout and its copy in Health show as one.
- [ ] Weekly volume per muscle group, counted in sets: 1 for the group of the exercise's primary muscle and 0.5 for each other group with a secondary one *(changed 2026-12-21, before: 0.5 for each secondary muscle)*. The comparison adds the total, where each set counts once.
- [ ] Exercise detail: weight and estimated 1RM progression, tonnage (kg × reps) per session and records. The 1RM uses the Epley formula (weight × (1 + reps / 30)) and only sets of 15 reps or fewer *(changed 2026-12-21, before: 10)*. Records are heaviest weight, highest estimated 1RM and best set (weight × reps).

**Settings**
- [ ] Stages: name, kind (deficit, transition, maintenance or other), start, optional end and note. Only one at a time: they do not overlap, and there can be days without a stage. If the previous one is still open, a button ends it the day before the new one starts.
- [ ] Status of each source with the date of its last data. Health is marked as behind with no new data in 36 hours; Hevy, if its sync fails or does not run for 1 day; Renpho gets a soft notice at 45 days.

**Weight limit alert**
- [ ] Fires when the weekly average is above the weight limit and does not come down for 3 weeks in a row (configurable number). The text suggests reviewing the plan with your doctor; the app gives no medical instructions. It can be closed, and it comes back the next week if it is still active.

**Screen states**
- [ ] Every chart distinguishes three cases: no data in the period, loading and API error. A screen is never left blank.

**Data gaps (vacations, days without the scale or the watch)**
- [ ] Data is never invented: a line never joins what comes before and after a gap, and gaps are not filled with zeros or averages.
- [ ] No data and zero are different things. A day without the watch or a week without weigh-ins shows as a gap and is named (UI text: "Sin pesajes, 3 semanas", i.e. "No weigh-ins, 3 weeks"). Not training is a real value: the month shows 0.
- [ ] A weight week counts with at least one weigh-in; with fewer than 3 it is marked as lower-confidence data.
- [ ] 7-day moving averages break if there are fewer than 4 days with data in the window.
- [ ] Home, with no weigh-ins this week: shows the last weekly average dimmed, with its date, and the summary sentence says how many days since the last weigh-in.
- [ ] A comparison needs data in at least half of the weeks of each side, and never in more than 4. If either side does not have it, it says "Sin datos para comparar" ("No data to compare") instead of the figures.
- [ ] Weight limit alert: weeks without weigh-ins neither count nor break the streak; only weeks with data count.
- [ ] A weight gap does not mark the source as behind: source status measures whether data arrives, not whether you weighed in.

### Should
- [ ] Compare two stages side by side with the same indicators *(in the report, M7)*.
- [ ] Install the app on the iPhone home screen from Chrome or Safari (its own icon, opens without the browser bar).
- [ ] Tapping a point on a chart shows its exact value and date.

### Could
- [ ] Relationships between metrics (for example, sleep against training volume).
- [ ] Workout calendar and streaks.

### Won't (version 1)
- Notifications outside the app and weekly summary: version 2.
- Offline use: not worth it for a single person.
- Data export: the originals already live in Health, Hevy and Renpho.
- Multi-user: the data model does not prevent it, but it is not built.

---

## Non-functional requirements

| Category | Requirement |
|---|---|
| **Phone first** | Every screen is fully usable on the iPhone, without zoom or horizontal scroll; buttons at least 44 × 44 px |
| **Browsers** | Works the same in any current browser: on the iPhone, Chrome (the one I use) and Safari, which share the WebKit engine there; on the computer, Chrome, Safari, Firefox and Edge. Nothing depends on a specific browser |
| **Performance** | Home shows data in under 2 s on 4G with the service awake; changing the period responds in under 1 s with up to 3 years of history |
| **Security** | No data without a session; Health Auto Export submissions only get in with their token; secrets outside the repository; database backups tested with a real restore before uploading real data |
| **Privacy** | Only the metrics in section 7 are received; no real data in code, tests or examples. Posts use made-up numbers (or it is decided per post) and never mention personal medical data |
| **Language and format** | Interface in Spanish (Mexico); numbers formatted es-MX; days cut in Mexico City time; weeks Monday to Sunday. Everything in the repositories (docs, code, comments, API messages) is in English |
| **Accessibility** | AA contrast with the Código Obsidiana tokens; charts do not rely on color alone (labels or patterns) |
| **Style** | Same visual style as codigo-obsidiana.dev |
| **Cost** | Infrastructure ≤ 200 MXN per month, with a spending limit configured |
| **Availability** | No availability commitment; until M3 it is acceptable for the service to take time to wake up |

---

## Main journey

1. At 5 am I weigh in; Renpho sends it to Health and Health Auto Export sends it to Tonalli.
2. I open Tonalli from the home screen: Home shows the 6 indicators up to date and, if it applies, the weight limit alert.
3. After training, within 2 hours the workout shows up in Workouts, already merged with its Health copy.
4. On the computer I open the report, pick the deficit stage and the maintenance stage, and see what changed in weight, body fat and volume.
5. Once a month I upload the Renpho CSV from Settings.

---

## Risks and mitigations

| Risk | Probability | Impact | Mitigation |
|---|---|---|---|
| Falling back to autopilot: Claude writes and I only approve | Medium | High (anti-goal) | One-concept PRs, mandatory comprehension questions, I diagnose first, a learning note per session |
| iOS delays or cuts Health Auto Export submissions | High | Medium | Source status with a 36 h threshold; resending the same data does not duplicate it (rule 10) |
| Hevy changes or limits its API | Low | High | Always keep the raw data (rule 8); the sync can be redone from scratch |
| Health data leak | Low | High | Security (M3) before any real data; dedicated token for intake; tested backups |
| Login does not work on the iPhone if the app and the API live on different domains (every iPhone browser blocks those cookies, Chrome included) | High | High | Solve it in the tech spec before M3 (custom domain for the API or another session mechanism) |
| A pace of 1 to 2 h per week stretches the project and it gets abandoned | Medium | High | Small milestones with something working every session; posts as public motivation |

---

## Dependencies

| Dependency | Type | Owner | Status |
|---|---|---|---|
| Health Auto Export with REST automations (requires a paid plan) | Third-party app | Itzli | Free trial until 2026-12-25; then the lifetime license is bought |
| Hevy API key (requires Hevy Pro) | Third-party service | Itzli | To be confirmed at the start of M4 |
| Railway, Vercel and codigo-obsidiana.dev DNS at GoDaddy | Infrastructure | Itzli | Existing accounts; projects to be created in M2 |
| `@codigo-obsidiana/design-tokens` and `@codigo-obsidiana/themes` | Design | Itzli (toolkit) | Published (3.0.0 and 0.2.0) |
| Wireframes of the 5 screens | Design | Itzli with Claude | Next document after this PRD |

---

## Open questions

| # | Question | Owner | Date | Status |
|---|---|---|---|---|
| 1 | Does Railway's free plan allow a custom domain, so login works on the iPhone from M3? | Claude (research), Itzli (decide) | Before the tech spec | Answered: no. The Free plan does not give container services a custom domain; the 30-day trial and Hobby do. Decided in the tech spec: move to Hobby at the start of M3, or have Vercel forward API calls from the app's own domain |
| 2 | What counts as a "strength session" in the Home indicator? | Itzli | Before the tech spec | Closed: Hevy, and the watch's strength workouts on days without Hevy (see Home) |
| 3 | Do Health Auto Export's REST automations require a paid plan? | Itzli | Before M5 | Closed: yes; trial until 2026-12-25 and then a lifetime license |
| 4 | Do posts show real or made-up numbers? | Itzli | When writing each post | Closed: made up, or decided per post. No personal medical data appears in a post |

---

## Milestones

By sessions, not by dates (detail in `docs/roadmap.md`): PRD approved; wireframes; tech spec; M2 skeleton (5 to 6 sessions); M3 security; M4 Hevy; M5 Health; M6 rules and dashboard replica; M7 explorable app; M8 wrap-up. Total: 23 to 28 sessions.

---

## Change history

| Version | Date | Author | Changes |
|---|---|---|---|
| v1.10 | 2026-12-22 | Itzli with Claude | M8 is live: the report compares 13 metrics, not 10. The version in the header now matches this table |
| v1.9 | 2026-12-22 | Itzli with Claude | M8 design, D12: the scale's extra metrics also show their change since about 30 days before |
| v1.8 | 2026-12-22 | Itzli with Claude | M8 design (`2026-12-22-m8-design.md`): the weight limit alert can be closed and comes back the next week if it is still active |
| v1.7 | 2026-12-21 | Itzli with Claude | M7 design (`2026-12-21-m7-design.md`), approved by Itzli: comparison off by default, with complete weeks and a rule for enough data; the report by periods or stages replaces comparing a period with another range or a stage; stages in one color |
| v1.6 | 2026-12-21 | Itzli with Claude | The 1RM takes sets of up to 15 reps, not 10: with 10, exercises trained with 12 to 15 had no estimate |
| v1.5 | 2026-12-21 | Itzli with Claude | Two decisions of M6b: a set counts once per muscle group, and workouts per month are three rows instead of a stacked bar |
| v1.4 | 2026-12-19 | Itzli with Claude | Translated to English: everything in the repositories is in English; only the app's user-facing text stays in Spanish |
| v1.3 | 2026-12-18 | Itzli with Claude | Text generalized so the repo can be public: stages use generic kinds (deficit, transition, maintenance, other), the weight limit alert has generic text, the limit is set by the user, and there are no medication names or personal data |
| v1.2 | 2026-12-18 | Itzli with Claude | Rules for data gaps (vacations, days without the scale or the watch): never invent, no data is different from zero, weight limit alert without counting empty weeks. Approved; to be revisited with real data |
| v1.1 | 2026-12-18 | Itzli with Claude | Approved. No dependence on a specific browser (Chrome on iPhone included). Strength session defined; Health Auto Export is paid (lifetime license); posts without real numbers or medical data; Railway Free without a custom domain for the API |
| v1.0 | 2026-12-18 | Itzli with Claude | First version: 5 screens, periods with comparison, volume in sets (1 and 0.5), Epley 1RM with ≤ 10 reps, non-overlapping stages, installable app, source thresholds, deletion without export |
