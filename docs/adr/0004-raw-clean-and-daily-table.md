# ADR-0004: Data in three layers (raw, clean and a derived daily table)

**Status**: Accepted
**Date**: 2026-12-18
**Authors**: Itzli Molina, with Claude
**Deciders**: Itzli Molina

## Context and problem statement

Data arrives from three sources with different formats and rhythms: Health Auto Export (JSON several times a day), Hevy (an API with edits and deletes) and Renpho (a monthly CSV). On top of that come 11 rules (design, section 7) and the PRD's gap rules: morning weigh-in, workouts that arrive twice, sleep dated by the wake-up day, "no data" being different from zero, the current day left out.

The app asks for any period (7, 30 or 90 days, year, all time or a custom range) with comparison, in under 1 second with up to 3 years of history. If a rule changes, the full history must be recomputable (rule 8).

## Decision drivers

- Each rule in a single place, with its test.
- Recompute everything without asking the sources again.
- Compare day by day against the manual dashboard (PRD metric: difference ≤ 1%).
- Fast period queries that are easy to read.

## Options considered

- **A. Raw → clean → a `daily_summary` table that gets rebuilt; periods are SQL over it** (chosen)
- B. Raw → clean, and each report aggregates on the fly from the clean tables
- C. Postgres materialized views instead of a table that the API rebuilds

## Decision outcome

**Chosen option**: A.
**Reason**: the rules that decide what each day is worth (morning weigh-in, workout merging, strength session, no data vs. zero) are applied once, when the day is built. Reports only aggregate days that are already clean.

**The three layers:**
1. **Raw** (`raw_payloads`): everything received, as is, with a hash that prevents storing it twice.
2. **Clean**: one record per real thing (`body_measurements`, `daily_metric_values`, `sleep_nights`, `workouts`, …), upserted by natural key.
3. **Derived** (`daily_summary`): one row per day. `rebuildDays(from, to)` rebuilds it in a transaction after each ingestion, and `daily:rebuild --all` rebuilds the full history.

### Consequences

**Positive:**
- A wrong rule gets fixed and everything is recomputed from the raw layer. *(Note 2026-12-22: `raw:replay` does it. It writes the clean rows again but deletes none, so a row the new rule no longer produces needs a migration: [runbook](../runbooks/raw-replay.md).)*
- The daily table can be checked against the manual dashboard row by row.
- With ~1,100 rows in 3 years, any period is instant.

**Negative:**
- The derived layer can fall behind if an ingestion does not call `rebuildDays`. Mitigation: ingestion always calls it within the same flow, and there are integration tests.
- More tables than option B.

**Risks:**
- Some calculations do not fit in a single day (weekly average, 7-day moving average, alert streak). Those are computed per query, over the daily table, and are not stored.

## Options analysis

### A. Derived daily table
**Pros:** rules in one place; recomputable; easy to check.
**Cons:** one more layer to keep up to date.

### B. Everything on the fly
**Pros:** fewer pieces; the derived data is never stale.
**Cons:** rules repeated in every report's SQL; hard to prove that two reports count the same way.

### C. Materialized views
**Pros:** Postgres stores the result; a `REFRESH` rebuilds it.
**Cons:** `REFRESH` rebuilds the whole view, not a few days; the rule logic ends up in view SQL, harder to test with Jest.

## Links

- Design, section 7 (rules): `docs/specs/2026-12-18-tonalli-design.md`
- PRD, data gaps: `docs/specs/2026-12-18-tonalli-prd-v1.md`
- Tech spec, sections 8 and 10: `docs/specs/2026-12-18-tonalli-tech-spec.md`
