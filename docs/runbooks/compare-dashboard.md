# Comparing the daily table with the manual dashboard

Checks that `daily_summary` gives the same numbers as the dashboard Tonalli replaces. Everything stays on the Mac: the script prints counts, dates and percentages, never a value, and the CSV files and the copied data live outside the repo and are deleted at the end.

## What it needs

A folder outside the repo with the dashboard's CSV files, under these names:

| File | Columns used |
|---|---|
| `gasto_diario.csv` (one row per day) | `fecha`, `pasos`, `activas_kcal`, `basal_kcal`, `tdee`, `ejercicio_min`, `sueno_h` |
| `peso_semanal.csv` (one row per week, from Monday) | `semana`, `peso_kg`, `grasa_pct` |
| `marcadores_mensual.csv` (one row per month) | `mes`, `fc_reposo`, `hrv_ms`, `vo2max`, `sueno_h` |

And the local database with a full daily table, made from a copy of production's clean tables. The copy is read-only for production and leaves out the user, the credentials and the raw data.

## Steps

1. Start an empty local database:

   ```bash
   docker compose up -d --wait db && pnpm migration:run
   ```

2. Copy the clean tables to a private file. `pg_dump` warns that `workouts` has a circular foreign key; the next step handles it:

   ```bash
   (umask 077; railway ssh --service Postgres -- sh -c 'pg_dump -U "$PGUSER" -d "$PGDATABASE" --data-only --no-owner -t daily_metric_values -t body_measurements -t sleep_nights -t workouts' > ~/tonalli-clean.sql)
   ```

3. Load it. **This empties the local database first.** `session_replication_role=replica` turns off the foreign keys while loading, because the user and the raw data are not in the copy:

   ```bash
   (echo "TRUNCATE users CASCADE; SET session_replication_role=replica;"; tr -d '\r' < ~/tonalli-clean.sql) | docker exec -i tonalli-db psql -q -U tonalli -v ON_ERROR_STOP=1
   ```

   ```bash
   docker exec tonalli-db psql -q -U tonalli -c "INSERT INTO users (id, email, password_hash) SELECT DISTINCT user_id, 'local@example.com', 'x' FROM daily_metric_values"
   ```

4. Rebuild and compare:

   ```bash
   pnpm daily:rebuild --all
   ```

   ```bash
   pnpm dashboard:compare --from 2025-09-03 --until 2026-12-13 --csv-dir <folder>
   ```

5. Delete the copy, the CSV folder and the local database:

   ```bash
   rm ~/tonalli-clean.sql && docker compose down -v
   ```

## Reading the result

Two values are equal when rounding alone explains the gap. `only dashboard` and `only tonalli` count the days that one side does not have.

### Differences found on 2026-12-21, all explained

| Data | Result | Why |
|---|---|---|
| Steps, active, basal and total energy, exercise | equal on all 466 days | |
| Sleep by day | 426 of 465 days differ | The dashboard adds each piece of sleep to the date it ends on, so it splits a night at midnight. Tonalli gives the whole night to the wake-up day (tech spec, rule 11). Splitting Apple Health's export the dashboard's way gives its number on 466 of 466 days. |
| Sleep by month | 5 of 16 months differ, up to 4.3% | The same split, averaged. |
| Weight by week | 63 of 66 weeks equal, the rest under 1% | The first week starts two days before Tonalli's history. In the last two weeks the dashboard used a later weigh-in on mornings with several; Tonalli always uses the first one before noon (rule 1). |
| Resting heart rate, HRV and VO2max by month | up to 0.7% | The dashboard averages every sample of the month; Tonalli averages the days, so a day with many samples does not count more. Averaging the samples gives the dashboard's number in every month. |
| Strength sessions by month (compared by hand, the script does not cover them) | 15 of 16 months equal | In October 2026 the dashboard counts 5 more: 2 are duplicate copies of a Hevy workout, and 3 were recorded only on the watch, which the rule left out since 2026-04-18. Those 3 were real strength workouts, so the rule changes to count them (tech spec, section 10). |
