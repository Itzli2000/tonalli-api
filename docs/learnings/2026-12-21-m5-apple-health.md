# M5: keep what arrives, then clean it

*2026-12-21. Plan: [`docs/plans/2026-12-20-m5-apple-health.md`](../plans/2026-12-20-m5-apple-health.md). PRs #32 and #34 to #40, with two fixes that came out during M6a: #43 and #44.*

> **Draft written by Claude, for Itzli to correct.** The facts come from the code and the PRs. What you would explain differently, or do not agree with, is yours to change.

## What works now

Apple Health data reaches Postgres in two ways. The history came once, from the Health app's XML export, through a script on the Mac. Day to day comes from three Health Auto Export automations on the iPhone. Both use the same service, [`health-ingest.service.ts`](../../src/health-data/health-ingest.service.ts).

All the example numbers below are made up.

## What there is to learn

**Raw and clean answer different questions.** `raw_payloads` keeps what arrived, as it arrived. The clean tables keep what we understood from it. The raw row is written first, before anyone checks the shape of the body. So a body we cannot read answers 422, but it is kept with its error, and the cause can be studied later. This already paid off: when a rule replaced history days with the wrong source, a migration wrote them again from the raw rows (#43).

**Idempotent means that twice leaves the same as once.** Two defenses do it, and each covers what the other cannot:

| What arrives again | What stops the duplicate |
|---|---|
| Exactly the same body | The SHA-256 of the body, unique in `raw_payloads`: it answers `duplicate` |
| A different body with some of the same days | The upsert: same day and metric, same row |

The second case is the normal one. Health Auto Export sends its last 7 days on every run, so today's body and yesterday's share six days but have different hashes. **The hash alone would not be enough.**

**"I already have it" is not "I already finished".** Suppose the API stores the raw row and dies before cleaning it. The same body comes again and its hash exists. If that meant "duplicate", those rows would never be cleaned. So a body is a duplicate only when its raw row has `processed_at`, which is written after the upserts. With steps that can be repeated, doing everything again replaces the rollback, and no big transaction is needed (#37).

**A 1 GB file does not have to fit in memory.** A parser that builds the whole document would need several GB. `sax` reads the file in pieces and calls a function for each tag ([`read-export.ts`](../../scripts/health-history/read-export.ts)). The script adds each record to the total of its day and forgets the record ([`summarize.ts`](../../scripts/health-history/summarize.ts)). What it keeps is one small total per day and metric, plus the weigh-ins and workouts, which are few. The whole export takes about 30 seconds.

**Two sources need a border.** The XML owns the days up to 2026-12-17, and Health Auto Export the days from 2026-12-18 ([`cutover.ts`](../../src/health-data/cutover.ts)). At first the date only limited what the script sent, and "Health Auto Export always wins" settled the rest. But its first runs also brought days from before the border, and replaced them. Now the date itself decides who wins, whatever arrives last.

**A unit is a claim, and it can be checked.** Health Auto Export sent energy in kJ, and there were reports of versions that write "kJ" next to a number in kcal. If the label is right, 2,092 kJ are 500 kcal. If it is wrong, dividing by 4.184 turns 500 kcal into 120, which still looks like a possible day. No test finds that, because the test believes the label too. Two comparisons did: the same days in the XML, which uses kcal, and then one day and some workouts in the Health app. The label was right. A unit that the code does not know is ignored, not guessed ([`hae-units.ts`](../../src/health-data/hae-units.ts)).

## What did not go as planned

- **A filter dropped data in silence.** The script accepted only records that name the watch, and Apple leaves the device out of resting heart rate and part of VO2max. The dry run looked right because it does not print those metrics. The fix also counts what is dropped, and the history was imported again without duplicating anything (#44).
- **`pipeline` never finished.** The stream of `sax` is an old kind that does not end its readable side. The script waits for the parser's own `end` event instead.
- **The last condition did not depend on code.** The API was ready on the first day, but only iOS decides when an automation runs. M6 was finished before M5 could close.

## Questions to check yourself

1. Today's body has a new hash and six days that were already stored. What keeps them from being duplicated?
2. Why is the raw row written before validating, and not after?
3. The history was imported again after #44. Why did the API not answer `duplicate`?

## Open

- One automatic run is confirmed. How regularly iOS runs them over several days is not known. The PRD measures it: the previous day's data before 10:00 on at least 90% of days, over 4 weeks.
- Not tested: whether an automatic run retries when the API answers with an error.
- No command cleans `raw_payloads` again yet.
- Next: M7, with periods, comparison and stages.
