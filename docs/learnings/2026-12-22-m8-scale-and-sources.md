# M8: a file from outside, and knowing what is missing

*2026-12-22. Design: [`docs/specs/2026-12-22-m8-design.md`](../specs/2026-12-22-m8-design.md). Plan: [`docs/plans/2026-12-22-m8-scale-sources-alert-deletion.md`](../plans/2026-12-22-m8-scale-sources-alert-deletion.md). PRs #101 to #118 here, and #65 to #77 in tonalli-web. Live since 2026-12-22.*

> **Draft written by Claude, for Itzli to correct.** The facts come from the code and the PRs. What you would explain differently, or do not agree with, is yours to change.

## What works now

The scale's CSV is uploaded from Ajustes. With it, Cuerpo shows fat mass next to muscle mass, and the latest value of the 7 metrics that Health does not carry. The report compares 13 indicators, not 10. Ajustes says whether each source is up to date, Inicio warns when the weekly weight stays above the limit, and all the health data can be deleted.

It was checked first with made-up data, and then with the real file, uploaded from the iPhone.

All the example numbers below are made up.

## What there is to learn

**Read a file by its names, not by its order.** The reader finds each column by its header ([`renpho-csv.ts`](../../src/renpho/renpho-csv.ts)). If the scale's app moves a column, nothing changes. If it renames one, the upload fails and says which one is missing. Reading "the ninth column" would do the opposite: it would keep working, with the wrong number.

**Not every mistake has the same size.** The answer depends on what is broken:

| What is wrong | What happens |
|---|---|
| One value (`--`, or out of range) | Only that value is left out |
| One row (a bad date, or a year like 1970) | The row is skipped and counted |
| The file (a column is missing, or no row can be read) | `422`, no weigh-in is stored, and the raw file is kept with its error |

The row from 1970 is not an invention for a test: a scale that loses its clock can write it. Accepted, it would make "Todo" start in 1970.

**"The same" has two meanings.** The same file has the same hash, so it is not read again. A newer file has another hash, but it repeats old weigh-ins, and there the key of the table (user, instant, metric) recognizes them. A file that failed is the exception: its hash exists, but it is read again, because having it is not the same as having finished with it. It is the lesson of M5, now with a file.

**Some states cannot be stored.** A source gets behind when nothing arrives. But if nothing arrives, no code runs to write "behind". So the table keeps only dates and the last error, and [`sourceState()`](../../src/sources/source-state.ts) works out the state when someone asks. Each source also has its own question: Health and the scale are judged by the last data, and Hevy by the last sync, because nobody trains every day.

**No data does not end a streak.** With an alert at 3 weeks, "above, nothing, above, above" is a streak of 3. The empty week does not count, and it does not start the count again ([`weight-alert.ts`](../../src/rules/weight-alert.ts)). If it did, a week of vacation would turn the alert off.

**To delete, first ask who is writing.** A Hevy sync that is running saves its cursor at the end. If the deletion ran in the middle, the history would be gone and the cursor would say "I already have it", so it would never come back. The deletion uses the two locks in different ways ([`data-deletion.service.ts`](../../src/data/data-deletion.service.ts)):

- **The sync's lock: try, and give up.** A first sync can take minutes, so it answers `409` and deletes nothing.
- **The rebuild's lock: wait.** A rebuild takes milliseconds.

**A foreign key does not bring its own index.** Five tables point to `raw_payloads`. When a raw row is deleted, Postgres looks for the rows that point to it, and without an index it reads the whole table, once for each raw row. With 5,000 made-up raw rows, the deletion took about 5 seconds; with the indexes, about 0.3 (#112).

**If the web has to guess, the API is missing a field.** The note "Tu CSV empieza la semana del…" was first worked out from the empty weeks at the start of the chart. After a month without the scale, that would be false. Now the API sends `muscleMassSince` (#115).

## What did not go as planned

- **An error that did not go away.** Good file, wrong file, and the good file again: the scale stayed "Con error". Each part did what its rule said, and the tests passed. It came out when all the states were seen in order, in the whole app (#117).
- **A new column is empty in the past.** Fat mass comes from data that was already there, but the table had to be rebuilt once in production to have it. So the order was: API, rebuild, and only then the web.
- **Two texts said more than was known.** "Es tu primera carga" also appeared after uploads far apart, and "Sin datos" next to a week that did have data. Both changed before going live (tonalli-web#76).

## Questions to check yourself

1. Why does the table not have a column that says "behind"?
2. You upload a file, it fails, and you upload the same file again. Why does it not answer "already uploaded"?
3. What would you lose if the deletion did not look at the sync's lock?

**Closing is checking with real data, outside the repo.** As in M7, the last check compared the app with a read-only SQL query in production: the muscle mass of the report, between stages, computed straight from the stored weigh-ins. It matches. Only that sentence enters the repo.

## Closed

- Deployed on 2026-12-22, with two migrations and one rebuild of the daily table. Itzli uploaded his file from the iPhone. The second time, nothing new was stored.
- **Known limit:** a file that starts before the rest of the data would show those early weeks as 0 workouts in Entrenos and in the report, when really there is no data.
- Next: a polish round ([roadmap](../roadmap.md)).
