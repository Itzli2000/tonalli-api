# Runbook: import the Apple Health history

How to load the Apple Health XML export into Tonalli, once, for the days before Health Auto Export took over (M5, [ADR-0005](../adr/0005-history-import-with-local-script.md)).

## What the script does

`pnpm history:import` reads `exportar.xml` as a stream (it never loads the whole file), summarizes it by day on the Mac, and groups the days by month. With `--api` it posts each month, in order, to `POST /ingest/health-history` with the same token Health Auto Export uses.

- It **stops at the first answer that is not 200** and prints the month and the error code. It never retries.
- **A rerun is safe.** The API keeps a hash of every body it received: a month it already has answers `duplicate` and changes nothing; a changed month upserts its rows.
- The output only says `stored` or `duplicate` per month. `--dry-run` prints per-month totals instead: those are health data and stay in the terminal, never in the repo, a PR or an issue.

## Before you start

- The export: in the Health app, profile → *Export All Health Data*. Unzip it; the file is `apple_health_export/exportar.xml` (`export.xml` in English).
- The cutover: the XML covers up to the day before Health Auto Export starts. For Tonalli that is `--from 2025-09-03 --until 2026-12-17`.
- The token comes **only** from the `TONALLI_INGEST_TOKEN` environment variable, never from an argument (arguments show up in `ps` and in the shell history). Read it without echo:

  ```bash
  read -rs TONALLI_INGEST_TOKEN && export TONALLI_INGEST_TOKEN
  ```

  Paste the token (1Password, the Health Auto Export item) and press Return. Nothing is shown.

## 1. Dry run

```bash
pnpm history:import ~/Desktop/muestras-salud/apple_health_export/exportar.xml --from 2025-09-03 --until 2026-12-17 --dry-run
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
pnpm history:import ~/Desktop/muestras-salud/apple_health_export/exportar.xml --from 2025-09-03 --until 2026-12-17 --api http://localhost:3000
```

Expect `N months sent: N stored, 0 duplicate`. **Run it again**: every month must say `duplicate` (`0 stored, N duplicate`). Then check that the rows per table (`daily_metric_values`, `body_measurements`, `sleep_nights`, `workouts`) equal what the summarizer produced, and clean up with `docker compose down -v`.

## 3. Production

Only after the local run passed, and with a fresh backup:

```bash
pnpm backup:prod
read -rs TONALLI_INGEST_TOKEN && export TONALLI_INGEST_TOKEN
pnpm history:import ~/Desktop/muestras-salud/apple_health_export/exportar.xml --from 2025-09-03 --until 2026-12-17 --api https://api.tonalli.codigo-obsidiana.dev
unset TONALLI_INGEST_TOKEN
```

Then check the counts (counts only, no values) with Railway's `railql-query`, and that `raw_payloads` has one processed `health_history` row per month with no error.

## When it fails

| Output | Meaning | What to do |
| --- | --- | --- |
| `<month> failed: 401 INVALID_INGEST_TOKEN` | Wrong or missing token | Read it again with `read -rs`; check it is the Health Auto Export token |
| `<month> failed: 422 INVALID_PAYLOAD` | The API rejected that month; the raw body is kept with its error | Read the error in `raw_payloads.error`, fix the summarizer, rerun: the earlier months answer `duplicate` |
| `<month> failed: 500 INGEST_USER_UNRESOLVED` | The database has zero or several users | Create the one user first |
| `<month> failed: 413 …` | A month is bigger than the API's 5 MB body limit | Not expected (months are far smaller); split the batch |
| `<month> failed: connect ECONNREFUSED` | The API is not running or the URL is wrong | Start it, check `--api` |
