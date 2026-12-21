# M6b: the same rule on two screens

*2026-12-21. Plan: [`docs/plans/2026-12-21-m6b-cuerpo-entrenos.md`](../plans/2026-12-21-m6b-cuerpo-entrenos.md). PRs #60 to #68 here, and #23 to #31 in tonalli-web.*

> **Draft written by Claude, for Itzli to correct.** The facts come from the code and the PRs. What you would explain differently, or do not agree with, is yours to change.

## What works now

Cuerpo, Entrenos and Ejercicio are live with real data, so every section of the navigation opens. "Sincronizar ahora" asks Hevy for changes without waiting for the hourly sync.

All the example numbers below are made up.

## What there is to learn

**Rounding and then comparing is not the same as comparing and then rounding.** Two sets of one session:

| Set | Exact | Rounded first |
|---|---|---|
| A | 20.04 kg × 10 = **200.40** | 20.0 kg × 10 = 200.0 |
| B | 22.26 kg × 9 = 200.34 | 22.3 kg × 9 = **200.7** |

The best set is A with the exact weights and B with the rounded ones. The session compared exact weights and the exercise compared rounded ones, so the two screens named a different best set. Both used the same function, [`bestSet()`](../../src/rules/sets.ts); what changed was the number they gave it. **Sharing the function is not enough: the rule also includes when you round.**

The tests of each route passed, because each one checked its own route. It came out with the web and the API running together, on the same data. Now the exact weight decides within a session. Between sessions the rounded one does, so that two sessions that both show 30.3 kg are never a record of each other ([`exercise.service.ts`](../../src/reports/exercise.service.ts)).

**A screen is also what it shows when data is missing.** Loading, error, no data, a gap of two weeks, one session, none in 90 days: each is a state that someone has to decide. Here the ones without a pattern were drawn and approved before their code, and the rest reused Inicio and Actividad. Two decisions came out of the drawings: no note with the dates of a gap under the chart, and one empty card, not two, in an exercise without recent sessions. In a drawing that change is cheap; in code it also changes tests and screenshots. Not everything was foreseen: several texts appeared while coding, and each PR lists them as pending.

**Small PRs do not need small deploys.** Fifteen partial PRs went to a `feat/m6b` branch in each repo, many of them stacked: each one starts from the previous one, so its diff shows only its own concept. Then one PR per repo went to `main`, which is one production build each. The defect above was fixed before any of it was live. The price is order: a stacked PR needs the one below it, and its base changes before the merge.

**The API goes first** because the two deploys are not simultaneous. A new API with the old web works, if nothing the old web reads is gone: `usualRange` left `GET /home` only after checking that the web did not read it. A new web with the old API would ask for routes that do not exist and show errors.

## Questions to check yourself

1. Both routes called `bestSet()`. Why did they answer differently?
2. Which test would have found it without opening the two screens?
3. What would you check before removing a field from a route that is live?

## Open

- Sync from Entrenos after a workout, and compare one session and one record with Hevy.
- Assisted exercises add the help of the machine as kilos, to match Hevy. Not checked against a real session.
- Next: M7, with periods, comparison and stages. M5 is still open.
