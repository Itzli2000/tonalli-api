# ADR-0005: Apple Health history is imported with a local script that sends monthly batches

**Status**: Accepted
**Date**: 2026-12-18
**Authors**: Itzli Molina, with Claude
**Deciders**: Itzli Molina

## Context and problem statement

Health Auto Export only sends day-to-day data. The history since September 3, 2025 comes from the Health app's full export: a ZIP with a 1 GB XML file, plus 415 MB of clinical documents the app does not use. That history is imported once, in M5.

The design already decided that the original file stays on the Mac, not in Postgres. What remains to decide is how the parts that are used reach the database.

## Decision drivers

- Do not send data the app does not use to the cloud (minimize health data).
- Do not load 1 GB into memory on a service with little RAM.
- The history must go through the same rules as day-to-day data.
- Do not expose Postgres to the internet.
- Running it twice must not duplicate anything (rule 10).

## Options considered

- **A. A script on the Mac that streams the XML, summarizes it by day and sends monthly batches to `POST /ingest/health-history`** (chosen)
- B. Upload the ZIP to the API and process it there
- C. A script on the Mac connected directly to the production database

## Decision outcome

**Chosen option**: A.
**Reason**: the large file and the clinical documents never leave the Mac, and the data enters through the same API, with the same token and the same upserts as Health Auto Export.

**Details:** `scripts/import-health-history.ts` in `tonalli-api`, using `sax`; it filters from September 3, 2025 (weigh-ins from August 29, 2025; see the update below) and only the metrics in section 7; steps and energy only from the Apple Watch; `--dry-run` prints monthly totals to compare against the manual dashboard before sending anything.

### Consequences

**Positive:**
- What gets uploaded is small (daily summaries) and only what the app uses.
- A single entry point and a single set of rules.
- It can be rerun when a rule changes.

**Negative:**
- The daily summary from the XML (watch only) and the Health Auto Export aggregate (watch plus iPhone) are not identical; the measured difference is under 0.2%.
- The stored raw data are the batches, not the original XML: going back to the XML means rerunning the script.

**Risks:**
- The week when the history hands over to Health Auto Export can mix both origins. The cutover day is decided at the start of M5 (tech spec, open question 4).

## Options analysis

### A. Local script with batches
**Pros:** minimizes data; same entry point and rules; little memory on the server.
**Cons:** one more script to maintain; the raw data is not the original file.

### B. Upload the ZIP
**Pros:** everything happens on the server and the raw data would be the original file.
**Cons:** 1.4 GB over HTTP; the clinical documents would reach the cloud; needs more RAM or more complex streaming on the server.

### C. Direct database connection
**Pros:** the quickest to write.
**Cons:** requires exposing Postgres to the internet; bypasses the API's rules and validations.

## Update 2026-12-21: weigh-ins start before the watch

September 3, 2025 is the watch's first day, but weigh-ins come from the scale and count from any source, and the scale started on August 29, 2025. Cutting them at the watch's date left the first days of weigh-ins out, and the Body screen's "all" period started late. The script now takes `--weigh-ins-from` (default `--from`, never later) for weight, body fat and lean mass; every other metric keeps `--from`. An option was chosen over a date fixed in the code so the script stays generic and the dates live in the runbook, like `--from`. Taking every weigh-in with no lower bound was discarded: an export can hold isolated weigh-ins from long before (another app, another scale), which are not part of this history. The decision above does not change.

## Links

- Design, section 7 (second M1 round): `docs/specs/2026-12-18-tonalli-design.md`
- Tech spec, section 9.2: `docs/specs/2026-12-18-tonalli-tech-spec.md`
- Related: ADR-0004 (three data layers)
