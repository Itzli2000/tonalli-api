# Comparing the daily table with the manual dashboard

Checks that `daily_summary`, and the six indicators of Inicio, give the same numbers as the dashboard Tonalli replaces. Everything stays on the Mac: the script prints counts, dates and percentages, never a value, and the CSV files, the JSON file and the copied data live outside the repo and are deleted at the end.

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

5. Optional: compare the six indicators of Inicio (next section).

6. Delete the copy, the CSV folder, the JSON file and the local database:

   ```bash
   rm -f ~/tonalli-clean.sql ~/tonalli-expected.json; docker compose down -v
   ```

## Comparing the six indicators

Checks the numbers Inicio shows, computed by the API's own code (`HomeService.indicators`), against the ones on the dashboard. It needs steps 1 to 3 and `pnpm daily:rebuild --all` from step 4, but no CSV files. The copied tables are enough: goals do not change these numbers, and the copy has all the history (the indicators read 17 weeks back).

1. Create the JSON file in an editor, so that no figure stays in the shell history:

   ```bash
   (umask 077; nano ~/tonalli-expected.json)
   ```

   These numbers are made up:

   ```json
   { "weight": 200.5, "bodyFat": 40.1, "energy": 1000, "sleep": 500, "steps": 4000, "strength": 5 }
   ```

   | Key | Figure on the dashboard | Unit |
   |---|---|---|
   | `weight` | average of the latest week with weigh-ins | kg |
   | `bodyFat` | the same, for body fat | % |
   | `energy` | average total energy of the last 30 days | kcal per day |
   | `sleep` | average of the last 14 nights | **minutes** (hours × 60) |
   | `steps` | average of the last 30 days | steps per day |
   | `strength` | strength sessions of the calendar month so far | sessions |

   Leave out a key, or set it to `null`, when the dashboard does not show that figure for that period.

2. Compare:

   ```bash
   pnpm dashboard:compare --indicators --as-of 2026-12-13 --expected ~/tonalli-expected.json
   ```

   `--as-of` is the **last day included**, not the day the dashboard was published. The dashboard of December 14 had data up to the 13th, so its date is `2026-12-13`. It matters most for `weight` and `bodyFat`: the 14th is a Monday, so with that date a weigh-in that morning is the whole week.

3. Delete everything with step 6 above.

Each line gives the difference as a percentage of the dashboard's figure:

- `within 1%`: it matches.
- `OVER 1%`: it needs a fix or a written reason. If the dashboard has a 0 and Tonalli does not, it says 100%.
- `not compared`: one side has no figure, and the line says which. `Tonalli has no data` also needs a reason.

A difference is not an error: the exit code is 1 only when the comparison could not run.

Only percentages go in the PR. For `strength` write just "equal" or "differs" and the reason, because the percentage of a small count gives the count away.

Known reasons for a difference, explained in the table below: sleep split at midnight, the first weigh-in before noon, and strength workouts recorded only on the watch or duplicated.

## Reading the result

Two values are equal when rounding alone explains the gap. `only dashboard` and `only tonalli` count the days that one side does not have.

### Daily table: differences found on 2026-12-21, all explained

| Data | Result | Why |
|---|---|---|
| Steps, active, basal and total energy, exercise | equal on all 466 days | |
| Sleep by day | 426 of 465 days differ | The dashboard adds each piece of sleep to the date it ends on, so it splits a night at midnight. Tonalli gives the whole night to the wake-up day (tech spec, rule 11). Splitting Apple Health's export the dashboard's way gives its number on 466 of 466 days. |
| Sleep by month | 5 of 16 months differ, up to 4.3% | The same split, averaged. |
| Weight by week | 63 of 66 weeks equal, the rest under 1% | The first week starts two days before Tonalli's history. In the last two weeks the dashboard used a later weigh-in on mornings with several; Tonalli always uses the first one before noon (rule 1). |
| Resting heart rate, HRV and VO2max by month | up to 0.7% | The dashboard averages every sample of the month; Tonalli averages the days, so a day with many samples does not count more. Averaging the samples gives the dashboard's number in every month. |
| Strength sessions by month (compared by hand, the script does not cover them) | 15 of 16 months equal | In October 2026 the dashboard counts 5 more: 2 are duplicate copies of a Hevy workout, and 3 were recorded only on the watch, which the rule left out since 2026-04-18. Those 3 were real strength workouts, so the rule changes to count them (tech spec, section 10). |

### The six indicators: result of 2026-12-21

The dashboard's figures came from its own rules, with the same windows as Tonalli.

| Indicator | As of 2026-12-13 | As of 2026-12-20 |
|---|---|---|
| Weight | 0.00% | 0.00% |
| Body fat | 0.00% | 0.00% |
| Energy | 0.00% | 0.00% |
| Sleep | 0.50% | **1.79%** |
| Steps | 0.00% | 0.01% |
| Strength | equal | equal |
| **Within 1%** | **6 of 6** | **5 of 6** |

**2026-12-13 is the acceptance date:** it is what the dashboard published on December 14 showed. The PRD metric is met.

**Why sleep differs as of 2026-12-20.** The dashboard changed its rule in the middle of the window:

- Up to December 13 it split each night at midnight and gave each piece to its own day.
- From December 14 it uses the whole night from Health Auto Export, as Tonalli does.

In a 14-night window the split cancels out, except at the edges:

- The window starts on December 7. The piece of that night before midnight belongs to the 6th, so it is left out.
- The piece of the next night before midnight, on December 13, is counted twice: once by itself, and once inside the whole night of the 14th.

These edges predict a difference of 1.75%, and the nights of December 7 to 13 account for 1.76%. The rest is rounding. The difference disappears when those nights leave the window, from `--as-of 2026-12-27` on. Tonalli's rule stays: a night belongs to the day you wake up (tech spec, rule 11).
