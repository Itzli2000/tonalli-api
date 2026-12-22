# Tonalli: version 1 roadmap

Design: `docs/specs/2026-12-18-tonalli-design.md`. Sessions of 1 to 2 hours, one per week. Each milestone gets its own detailed plan, written right before it starts, so every plan uses what the previous one taught us (real formats, problems found).

| Milestone | What works at the end | Approx. sessions | Main backend concept | Possible post |
|---|---|---|---|---|
| **M1. Validation with real data** | Answers to the questions in section 7 of the design, using a real Health Auto Export JSON and a real Hevy response. No app code | 1 | Reading and understanding third-party data | "Before the first table: look at the data" |
| **M2. End-to-end skeleton** | `tonalli-api` and `tonalli-web` repos, Nest API with Postgres in Docker, OpenAPI contract, CI in both, API on Railway and web on Vercel with the Código Obsidiana tokens; the web shows the status of the API and the database | 5 to 6 | Server, configuration, Docker, API contract, deployment | "My first deployed backend, explained from scratch" |
| **M3. Security before data** | Single-user login, Health Auto Export token, tested Postgres backups. No real data reaches the cloud before this | 2 to 3 | Authentication, sessions, secrets, backups | "Protecting a personal API" |
| **M4. Hevy** | Full workout history in Postgres and scheduled change-based sync | 3 | HTTP clients, pagination, idempotency, scheduled jobs | "Syncing with a third-party API" |
| **M5. Apple Health** | Endpoint that receives Health Auto Export, raw data stored, XML history import | 3 to 4 | Ingestion, raw vs. clean data, large imports | — |
| **M6. Rules and dashboard replica** | The data rules applied in the API with tests; the manual dashboard views working with real data | 3 to 4 | Business rules, aggregation SQL | "The hidden rules of my data" |
| **M7. Explorable app** | Periods, comparison and stages *(exercise detail and volume per muscle group moved to M6b)* | 3 to 4 | Endpoint design with filters, SQL by period | — |
| **M8. Version 1 wrap-up** | Renpho CSV, source status, weight limit alert, extras if time allows | 3 | File uploads, monitoring, rules | Series retrospective |

**Approximate total:** 23 to 28 sessions, about 5 to 7 months at one session per week.

**Costs by stage:** M1 to M3 on Railway's free plan (30-day trial with 5 USD, then the Free plan: 0.5 GB of RAM per service, up to 3 services, 0.5 GB of disk, services that sleep when idle). Moving to Hobby (5 USD per month, with a spending limit) **before M4**, for two reasons: the scheduled Hevy sync does not run while the service sleeps, and from then on the database holds real data that should not depend on a plan that can be paused.

**Change from the design:** security (M3) comes before any real data. The design left it for the end, but it makes no sense to upload your weight to an open API, even for a few weeks.

**Change 2026-12-18:** two repos (`tonalli-api` and `tonalli-web`) instead of a monorepo, with types generated from the OpenAPI contract and the Código Obsidiana visual style. M2 goes from 7 to 9 tasks (the OpenAPI contract and the `tonalli-web` base are added), so it takes one more session.

**M4 closed 2026-12-20:** backfill and hourly events (edits and deletions) checked in production. Next: M5 (`docs/plans/2026-12-20-m5-apple-health.md`).

**M6a closed 2026-12-21:** M6 was split in two. M6a is live: the daily table, Inicio, Actividad and the goals in Ajustes (`docs/plans/2026-12-20-m6a-daily-table-inicio-actividad.md`). The PRD metric is met: the 6 indicators are within 1% of the manual dashboard (`docs/runbooks/compare-dashboard.md`).

**M6b closed 2026-12-21:** Cuerpo, Entrenos and Ejercicio are live, with "Sincronizar ahora" (`docs/specs/2026-12-21-m6b-design.md`, `docs/plans/2026-12-21-m6b-cuerpo-entrenos.md`). Two pieces came from M7: sets per muscle group and the exercise detail. Still to confirm: a sync after a workout, and one session and one record compared with Hevy. With M6b, M6 is done.

**M5 closed 2026-12-21:** the Health history is imported and the three Health Auto Export automations feed production (`docs/plans/2026-12-20-m5-apple-health.md`). It closed after M6 because it was waiting for a run made by the app on its own, not by hand. One is confirmed, on 2026-12-21; how regularly iOS runs them over several days is not known. Next: M7.

**M7 closed 2026-12-21:** periods, comparison, stages and the report are live (`docs/specs/2026-12-21-m7-design.md`, `docs/plans/2026-12-21-m7-periods-comparison-stages.md`). The final PRs (tonalli-api#95, tonalli-web#64) deployed with the stages migration, one comparison of real data matched a read-only SQL query, and Itzli checked it on the iPhone in both themes. After the merge, the API compresses its responses (#97) and the history import can start weigh-ins earlier (#98).

**M8 live 2026-12-22, not closed yet:** the scale CSV upload, body composition and the latest analysis in Cuerpo, three new rows in Informe, the state of each source, the weight limit alert and the full deletion (`docs/specs/2026-12-22-m8-design.md`, `docs/plans/2026-12-22-m8-scale-sources-alert-deletion.md`). The final PRs (tonalli-api#118, tonalli-web#77) deployed with two migrations, and the daily table was rebuilt once. It is the last milestone of version 1. Three things are left to close it:

- Itzli uploads his own CSV from the iPhone, twice, and checks the screens in both themes.
- One row of Informe is checked with a read-only SQL query, outside the repo.
- Itzli corrects the drafts of the retrospective (`docs/retrospective-v1.md`) and of the learning note.

**Next: a polish round**, without new data or new rules. Not planned in detail yet:

- **A button for the profile** and to sign out.
- **A new visual design for Informe.** It includes the stage picker, where two long names that start the same are cut at the same letter on a phone.
- **A short crossfade** of about 200 to 250 ms when the period changes, instead of drawing the charts' entrance again (section 7 of `docs/specs/2026-12-21-horizonte-2-design.md` changes when it is built).
- **A theme selector.** The API already stores the preference; the web only follows the system.
- **Small things in Cuerpo,** seen in the last check of M8: "Ver informe" touches the period selector on desktop; the label "Sin báscula" can be wider than its hatched area; and on a phone, in "Todo", the weight line can cross the label "Donde sueles estar".

**Also pending:**

- The move to Hobby is due before the trial ends in mid-January 2027.

**Change 2026-12-20:** M4 went live while the workspace is still on Railway's 30-day trial, which does not sleep services, so the hourly sync runs. The move to Hobby with a 10 USD limit is still due before the trial ends (mid-January 2027). Backups are a weekly encrypted `pg_dump` from the Mac (`docs/runbooks/backups.md`), because Railway's backups are a Pro feature.

**Change 2026-12-18 (tech spec, ADR-0002):** Hobby moves up to **the start of M3**, because login on the iPhone needs the custom domain `api.tonalli.codigo-obsidiana.dev`, which the Free plan does not offer. M2 stays on the free plan.

**Change 2026-12-19:** everything in the repositories is written in English. Only the app's user-facing text stays in Spanish (Mexico).
