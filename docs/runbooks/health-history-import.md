# Runbook: import the Apple Health history

How to load the Apple Health XML export into Tonalli, once, for the days before Health Auto Export took over (M5, [ADR-0005](../adr/0005-history-import-with-local-script.md)).

## What the script does

`pnpm history:import` reads `exportar.xml` as a stream (it never loads the whole file), summarizes it by day on the Mac, and groups the days by month. With `--api` it posts each month, in order, to `POST /ingest/health-history` with the same token Health Auto Export uses.

- It **stops at the first answer that is not 200** and prints the month and the error code. It never retries.
- **A rerun is safe.** The API keeps a hash of every body it received: a month it already has answers `duplicate` and changes nothing; a changed month upserts its rows.
- The output only says `stored` or `duplicate` per month. `--dry-run` prints per-month totals instead: those are health data and stay in the terminal, never in the repo, a PR or an issue.

## Before you start

- The export: in the Health app, profile → *Export All Health Data*. Unzip it; the file is `apple_health_export/exportar.xml` (`export.xml` in English).
- The dates: the XML covers up to the day before Health Auto Export starts, and from the watch's first day. For Tonalli that is `--from 2025-09-03 --until 2026-12-17`.
- Weigh-ins come from the scale, not the watch, and the scale started earlier: `--weigh-ins-from 2025-08-29`. It only moves weight, body fat and lean mass; it defaults to `--from` and cannot be later.
- The token comes **only** from the `TONALLI_INGEST_TOKEN` environment variable, never from an argument (arguments show up in `ps` and in the shell history). Read it without echo:

  ```bash
  read -rs TONALLI_INGEST_TOKEN && export TONALLI_INGEST_TOKEN
  ```

  Paste the token (1Password, the Health Auto Export item) and press Return. Nothing is shown.

## 1. Dry run

```bash
pnpm history:import ~/Desktop/muestras-salud/apple_health_export/exportar.xml --weigh-ins-from 2025-08-29 --from 2025-09-03 --until 2026-12-17 --dry-run
```

Compare a few months with a source you trust (the Health app, a spreadsheet). It takes about 30 s for a 1 GB export. Read the `ignored:` lines at the end: each one is a kind of record that was left out, with its count.

## 2. Local run

```bash
docker compose up -d --wait db
pnpm migration:run
pnpm user:create --email you@example.com   # ingestion needs exactly one user
pnpm build && node dist/main               # in another terminal
```

With the made-up local token from the README (`local-ingest-token-not-real`):

```bash
export TONALLI_INGEST_TOKEN=local-ingest-token-not-real
pnpm history:import ~/Desktop/muestras-salud/apple_health_export/exportar.xml --weigh-ins-from 2025-08-29 --from 2025-09-03 --until 2026-12-17 --api http://localhost:3000
```

Expect `N months sent: N stored, 0 duplicate`. **Run it again**: every month must say `duplicate` (`0 stored, N duplicate`). Then check that the rows per table (`daily_metric_values`, `body_measurements`, `sleep_nights`, `workouts`) equal what the summarizer produced, and clean up with `docker compose down -v`.

## 3. Production

Only after the local run passed, and with a fresh backup:

```bash
pnpm backup:prod
read -rs TONALLI_INGEST_TOKEN && export TONALLI_INGEST_TOKEN
pnpm history:import ~/Desktop/muestras-salud/apple_health_export/exportar.xml --weigh-ins-from 2025-08-29 --from 2025-09-03 --until 2026-12-17 --api https://api.tonalli.codigo-obsidiana.dev
unset TONALLI_INGEST_TOKEN
```

Then check the counts (counts only, no values) with Railway's `railql-query`, and that `raw_payloads` has one processed `health_history` row per month with no error.

## Adding the early weigh-ins (2026-12-21)

The first production import used `--from 2025-09-03` for everything, so the weigh-ins from 2025-08-29 to 2025-09-02 are missing. To add only them, send August and September again; the other months are not touched:

```bash
pnpm backup:prod
pnpm history:import ~/Desktop/muestras-salud/apple_health_export/exportar.xml --weigh-ins-from 2025-08-29 --from 2025-09-03 --until 2025-09-30 --dry-run
read -rs TONALLI_INGEST_TOKEN && export TONALLI_INGEST_TOKEN
pnpm history:import ~/Desktop/muestras-salud/apple_health_export/exportar.xml --weigh-ins-from 2025-08-29 --from 2025-09-03 --until 2025-09-30 --api https://api.tonalli.codigo-obsidiana.dev
unset TONALLI_INGEST_TOKEN
railway ssh --service tonalli-api -- npm run daily:rebuild:prod -- --all
```

- The dry run must show `2025-08` with weigh-ins and `days with steps 0`, `nights 0`, `workouts none`: only the scale before the watch.
- Run it from `tonalli-api` with this change checked out (the API itself does not change, so it does not wait for a deploy). Expect `2 months sent to …: 2 stored, 0 duplicate`. August is new; September is a different body (it now has the weigh-ins of September 1 and 2), so it is stored and its rows are upserted. Daily values, nights and workouts keep the same keys and values, so nothing is duplicated. A second run answers `0 stored, 2 duplicate`.
- Each ingestion already rebuilds `daily_summary`; the explicit rebuild is a cheap check that it ends with no error.
- Check with counts only, never values, in `psql` over `railway ssh --service Postgres -- sh -c 'psql -U "$PGUSER" -d "$PGDATABASE"'`:

  ```sql
  SELECT local_day, count(*) FROM body_measurements WHERE local_day < '2025-09-03' GROUP BY 1 ORDER BY 1;
  SELECT min(day) FROM daily_summary WHERE weight_kg IS NOT NULL OR body_fat_pct IS NOT NULL;
  SELECT body->>'month', processed_at IS NOT NULL AS processed, error FROM raw_payloads
   WHERE source = 'health_history' AND body->>'month' IN ('2025-08', '2025-09') ORDER BY received_at;
  ```

  `daily_summary` keeps the first weigh-in **before 12:00** of each day (rule 1). A day whose only weigh-ins are in the afternoon has rows in `body_measurements` but no weight in `daily_summary`, so the Body screen starts on the first day with a morning weigh-in.

## When it fails

| Output | Meaning | What to do |
| --- | --- | --- |
| `<month> failed: 401 INVALID_INGEST_TOKEN` | Wrong or missing token | Read it again with `read -rs`; check it is the Health Auto Export token |
| `<month> failed: 422 INVALID_PAYLOAD` | The API rejected that month; the raw body is kept with its error | Read the error in `raw_payloads.error`, fix the summarizer, rerun: the earlier months answer `duplicate` |
| `<month> failed: 500 INGEST_USER_UNRESOLVED` | The database has zero or several users | Create the one user first |
| `<month> failed: 413 …` | A month is bigger than the API's 5 MB body limit | Not expected (months are far smaller); split the batch |
| `<month> failed: connect ECONNREFUSED` | The API is not running or the URL is wrong | Start it, check `--api` |
