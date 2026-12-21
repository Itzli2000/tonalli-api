# M6a: one table that can always be rebuilt

*2026-12-21. Plan: [`docs/plans/2026-12-20-m6a-daily-table-inicio-actividad.md`](../plans/2026-12-20-m6a-daily-table-inicio-actividad.md). PRs #41 to #58 here, and #12 to #22 in tonalli-web.*

> **Draft written by Claude, for Itzli to correct.** The facts come from the code and the PRs. What you would explain differently, or do not agree with, is yours to change.

## What works now

Inicio and Actividad are live with real data. Both read `daily_summary`, a table with one row per day that the API rebuilds after every Health ingestion and every Hevy sync that brings changes. The six indicators of Inicio are within 1% of the manual dashboard.

All the example numbers below are made up.

## Concepts

**Rebuild, do not patch.** `daily_summary` is *derived* data: everything in it can be computed again from the clean tables. So the code never fixes a cell. It deletes the days and inserts them again, in one transaction ([`daily.repository.ts`](../../src/daily/daily.repository.ts)). That makes it **idempotent**: running it once or five times on the same data leaves the same values. A patch is not like that. "Add 1 workout to Tuesday", run twice, adds 2.

**The simplest correct update can be to redo everything.** The plan was to rebuild only the days that arrived. It had two holes. A workout moved to another date changes two days, and the sync only sees the new one. And a workout synced on its own day was never written, because today is left out and Hevy does not send it again tomorrow. Now any change rebuilds the whole history ([`daily-refresh.service.ts`](../../src/daily/daily-refresh.service.ts)): about 20 ms for three made-up years on the Mac. With millions of rows this would be the wrong choice.

**When two sources bring the same day, someone has to own it.** The history came from Apple's XML, and Health Auto Export sends its last 7 days again on every run. With the rule "Health Auto Export always wins", that resend replaced five days of history. Now a date decides, not the order of arrival: the XML owns the days up to 2026-12-17, Health Auto Export the rest, and the other source only fills what is missing ([`cutover.ts`](../../src/health-data/cutover.ts)). The rule is applied **on write**, in the upsert ([`health.repository.ts`](../../src/health-data/health.repository.ts)). Applied on read, every query would have to remember it.

**An upsert only recognizes the same key.** It avoided duplicated days, because a day is its own key. It could not avoid 13 duplicated workouts, because each source gives the same workout a different id.

**`null` is not 0.** No steps recorded is `null`; a day without training is 0 workouts. The difference shows in averages. With 8,000 steps on 4 days and no data on 3, the average is 8,000, not 4,571. So averages divide by the days with data ([`weekly.ts`](../../src/rules/weekly.ts)), and the 7-day average is `null` with fewer than 4 of them ([`moving-average.ts`](../../src/rules/moving-average.ts)): with so few, the number would say more than the data does.

**Compute in the API, draw in the web.** `GET /activity` sends its bars already grouped by week, and counts like "38 of 80 days reached the goal" ([`activity-bars.ts`](../../src/rules/activity-bars.ts)). If the web grouped the days, the rule about missing data would live in two places, and one could divide by 7 when only 5 days have data. As pure functions, the rules are tested without a database or a browser.

**"Yesterday" needs a place.** At 23:30 on the 20th in Mexico City it is already 05:30 on the 21st in UTC. A server that asks UTC for "yesterday" gets the 20th, a day that is not over yet. So the instant is turned into a local day first, and one day is subtracted after ([`yesterday.ts`](../../src/daily/yesterday.ts)). Its test uses exactly that hour.

## Checking against an independent reference

Tests check that the code does what we meant. They do not check that what we meant is right. The manual dashboard is a second calculation, made in another way, so it can. The steps are in [`compare-dashboard.md`](../runbooks/compare-dashboard.md).

- **It found a wrong rule.** Three real strength workouts, recorded only on the watch, were not counted. The code did what the rule said; the rule was wrong (#48).
- **It has to call the real code.** The script uses `HomeService.indicators`, the same function that serves Inicio. A copy of the queries would only prove that the copy is right.
- **An average can hide a difference.** Sleep differs on 426 of 465 days, because the dashboard split each night at midnight. The 14-night average as of December 13 is only 0.50% off: what one day loses, the next one gains.
- **What does not cancel is at the edges.** As of December 20, sleep is 1.79% off. The dashboard had changed its rule on December 14, inside the window. One piece of a night is left out at the start, and another is counted twice where the rule changes. Those edges predict 1.75%.
- **An explanation that predicts the number is better than one that sounds right.** "The dashboard counts sleep differently" was true, but it would fit any difference. Computing how much the edges add up to is what closed the question.
- **A difference does not say who is wrong.** Here Tonalli keeps its rule: a night belongs to the day you wake up.

## What did not go as planned

- **The plan did not match the tables.** It assumed a day could hold both sources; the tables keep one row per day. It came out while preparing `daily_summary`, and became a task of its own (#43).
- **A filter was dropping data in silence.** The history import accepted only records that name the watch, and Apple leaves the device out of resting heart rate. All of it was missing. The script now prints how many records it drops for that reason (#44).
- **Inicio was built twice.** The first version followed its mockups; the same day the design changed to Horizonte 2, and visx gave way to Recharts. The API needed only new fields.
- **The acceptance date was off by one.** The plan said December 14, but the dashboard published that day had data up to the 13th.

## Numbers for the post

- 18 PRs in the API and 11 in the web.
- 474 days in the table after the first full rebuild in production.
- Steps, energy and exercise equal to the dashboard on all 466 days compared.
- 6 of 6 indicators within 1%.

## Questions to check yourself

1. Why is it safe to delete `daily_summary`, but not `raw_payloads`?
2. What would break if the cutover were applied on read, and one query forgot it?
3. Why can 426 different days give an average that is only 0.50% off?

## Open

- Check Inicio and Actividad on the iPhone with real data, in both themes.
- No command cleans `raw_payloads` again yet. If a cleaning rule changes, that has to be written.
- Next: M6b, with Cuerpo and Entrenos.
