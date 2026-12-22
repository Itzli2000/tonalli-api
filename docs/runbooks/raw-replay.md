# Runbook: clean the raw data again

`raw:replay` reads every stored raw row again, cleans it with the rules the code has now, and rebuilds the daily table. It is what makes the promise of [ADR-0004](../adr/0004-raw-clean-and-daily-table.md) true: a wrong rule gets fixed, and the history is computed again from the raw layer.

## When to use it

- A rule that turns raw data into clean rows was wrong, and its fix is live: a unit, a date, a field read from the wrong place, the cutover, the normal name of an activity.
- The clean tables will have something new that the raw rows already bring.
- Bodies that failed when they arrived can be read now.

If only a rule of the daily table changed (the morning weigh-in, the strength sessions), `daily:rebuild --all` is enough.

## What it does

- It reads the raw rows of all the sources in the order in which they were cleaned, one body at a time, and writes them with the same functions as the live ingestion. Then it joins the workouts that arrived twice and rebuilds the daily table once.
- **All or nothing.** It is one transaction. The app shows the old data until the end, and a run that stops halfway leaves everything as it was. It is safe to repeat.
- It never calls Hevy. It does not write `raw_payloads` or `source_status`: the cursor, the dates and the errors that Ajustes shows stay the same.
- **A raw row that cannot be cleaned** is reported with its id and the name of the error, leaves nothing behind, and the rest goes on.

While it runs:

- **A Hevy sync** is refused with `SYNC_IN_PROGRESS`. The next hourly one catches up. If a sync is already running, `raw:replay` does not start: try again in a minute.
- **A Health body or a scale file** is stored raw at once, waits for the replay to end, and is cleaned after it. The phone may show a timeout, but the API finishes the work.
- **The full deletion** is refused, as during a sync.

A dry run does the same work and undoes it at the end, so it makes the others wait in the same way.

## What it does not do

- **It does not delete clean rows.** When the fixed rule no longer produces a row, or gives it another key (another day, another time), the old row stays, next to the new one. Those rows need a migration that deletes them, as `1797853242939-restore-history-before-cutover.ts` did. "How to check it" says how to find them. The exercises and sets of a Hevy workout are the exception: each write replaces all of them.
- **It cannot make an exercise that was asked for on its own.** When a workout uses an exercise that is not in the catalog, the sync asks Hevy for it, and that answer is not stored raw. The exercise stays in `exercise_templates`, so a replay finds it there, but does not write it again. If it is not there, the page is reported with `MissingTemplateError`.

## 1. Try it locally

With the restored copy of a backup (`docs/runbooks/backups.md`, "Checking a backup") as the local database:

```bash
pnpm raw:replay --all --dry-run
pnpm raw:replay --all
```

Delete that copy when you finish: it has real data.

## 2. Production

The command runs inside the service, so it uses the rules that are deployed. Merge and deploy the fix first.

```bash
pnpm backup:prod
railway ssh --service tonalli-api -- npm run raw:replay:prod -- --all --dry-run
```

The options go **after** the last `--`. Before it, `npm` keeps them for itself. The last line must say `Dry run: nothing was saved`.

Read the output before going on. It looks like this, with made-up figures:

```text
health_auto_export aggregated: 40 raw rows, 1 failed; 280 daily values, 38 nights, 0 body values, 0 workouts
hevy event: 12 raw rows, 0 failed; 9 workouts, 1 deletions
FAILED raw 00000000-0000-0000-0000-000000000000 (health_auto_export aggregated): InvalidHealthPayloadError, as when it arrived
100 days rebuilt
Dry run: nothing was saved
```

- The counts are what was written, not how many rows the tables have: a day that arrived 7 times counts 7 times.
- `as when it arrived` is a body that already failed then. It is not a reason to stop.
- **A `FAILED` without those words is a reason to stop.** The new rule cannot read something the old one could. If that body had the newest version of a day or a workout, the replay would bring an older one back. Fix the rule first.

Then, without `--dry-run`:

```bash
railway ssh --service tonalli-api -- npm run raw:replay:prod -- --all
```

## How to check it

- The output is the same as in the dry run, plus whatever arrived in between, and ends with `Saved`.
- `raw:replay --all --dry-run` again gives the same counts.
- The profile menu shows the same counts and dates as before, unless the fix changes them.
- The day that showed the problem looks right in the app.
- The daily values nothing wrote in this run, with counts only. Any row here is left over from an old rule, or came from a body that failed now. Put the time when the run started:

  ```sql
  SELECT metric, count(*) FROM daily_metric_values WHERE updated_at < '2030-01-01T00:00:00Z' GROUP BY 1;
  ```

  The other clean tables do not have that column. For them, compare the number of rows before and after: more rows than before, when no new data was expected, means that a key changed.

To go back, deploy the previous rule and run `raw:replay` again. If the new rule left rows with other keys, restore the backup.
