# Tonalli version 1: retrospective

> **Draft written by Claude on 2026-12-22, for Itzli to correct.** The facts come from the documents, the code and the PRs. What only Itzli can know is written as a question, marked **[Itzli]**. The goal of the project is that he can tell this without help, so the best correction is to say it in his own words.

**Where version 1 is today:** its last milestone, M8, is live since 2026-12-22, but not closed. Three things are missing: the first upload of the real scale file, the check on the iPhone, and one row of the report compared with SQL.

## What version 1 is

My health data lives in three apps that do not talk to each other: Apple Health, Hevy and the scale's app. Tonalli brings it together in one place, applies rules that are written down, and lets me look at it by period, by stage and by exercise, from the phone.

It has one user. It alerts, but it does not give medical advice.

The product is the pretext. The goal is to learn backend: to be able to explain how data arrives, how it is stored, how it is served, how it is deployed, and what happens when something fails.

| Screen | What it answers |
|---|---|
| Inicio | How am I doing today? Six indicators, one sentence, and the alerts |
| Cuerpo | Weight, body fat, fat mass and muscle mass, week by week |
| Actividad | Energy, steps, sleep and fitness |
| Entrenos | Workouts, sets per muscle group, and each exercise |
| Informe | What changed between two periods, or between two stages |
| Ajustes | Sources, goals, stages and deletion |

## The architecture

```mermaid
flowchart LR
    HAE["iPhone: Health Auto Export"] -->|"POST with a token"| API
    WEB["Web app: React, on Vercel"] <-->|"HTTPS with a session cookie"| API
    API["API: NestJS in Docker, on Railway"] -->|"every hour"| HEVY["Hevy API"]
    API <--> DB[("Postgres, on Railway")]
```

- **The web only draws.** Averages, changes, streaks and states are computed in the API, so a rule lives in one place.
- **The API is one program that is always on.** It answers requests, and it also runs the hourly Hevy sync.
- **Postgres keeps everything,** the sessions too.
- **There are two repos and one contract.** The API writes `openapi.json`, and the web generates its types from it. If the API removes a field, the web does not compile ([ADR-0001](adr/0001-two-repos-with-openapi-contract.md)).
- **The web and the API share a site:** `tonalli.codigo-obsidiana.dev` and `api.tonalli.codigo-obsidiana.dev`. The browsers of the iPhone block cookies between different sites, so without this the login would not work there ([ADR-0002](adr/0002-api-on-same-site-subdomain.md)).

### Three layers of data

This is the most important idea of the project ([ADR-0004](adr/0004-raw-clean-and-daily-table.md)).

| Layer | What it has | If it is lost |
|---|---|---|
| **Raw:** `raw_payloads` | What arrived, exactly as it arrived | It cannot be computed again |
| **Clean:** weigh-ins, nights, daily values, workouts | One row for each real thing, without duplicates | It can be made again from the raw layer. No command does it yet |
| **Daily table:** `daily_summary` | One row per day, with the rules applied | One command rebuilds it |

Every ingestion follows the same order: **store the raw data, clean it, note the state of the source, rebuild the daily table.**

Two ideas hold it together:

- **Twice is the same as once.** The same body is recognized by its hash. Different bodies with the same day or workout are recognized by the key of the row, which is updated and not added.
- **No data is not zero.** A day without the watch is `null`. A day without training is 0. An average divides only by the days that have data.

### Deployment

1. A PR is merged to `main`.
2. Railway builds the Docker image, runs the pending migrations, and waits for `/health` to answer before it sends traffic to the new version. If a migration fails, the old version stays.
3. Vercel builds the web from its own `main`.

When a change touches both, the API goes first: the old web can live with new fields, but a new web cannot live without them.

## The four data flows

### 1. Health: the iPhone sends

*Example: the weigh-in of this morning.*

1. The scale writes the weight in Apple Health.
2. Health Auto Export, an app on the iPhone, sends it to `POST /ingest/health-auto-export`. There are three automations: daily totals, weigh-ins and workouts.
3. The API checks the token. It does not have the token, only its SHA-256.
4. It stores the body raw, before trying to understand it.
5. It cleans it: units, dates, and only the metrics on the list. A workout that Hevy also wrote in Health is joined with its original.
6. It notes that Health sent data now, and rebuilds the daily table.

**Why like this:** Apple has no server to ask for this data. The phone has to send it.

**What happens when something fails:**

| Failure | What happens |
|---|---|
| iOS does not run the automation | The next one sends the last 7 days again. After 36 hours without data, Inicio says so |
| The same data arrives twice | Nothing is duplicated |
| The body has another shape | `422`. The raw body is kept with its error |
| The API stops halfway | The raw row is not marked as finished, so the same body is cleaned when it arrives again |

**The history was another road.** The export of the Health app is a 1 GB file. A script on the Mac read it in pieces, added it up by day, and sent one batch per month ([ADR-0005](adr/0005-history-import-with-local-script.md)). Up to 2026-12-17 the history decides, and from 2026-12-18 Health Auto Export does.

### 2. Hevy: the API asks

*Example: a workout that ended half an hour ago.*

1. Every hour, at minute 23, the API wakes up its sync. "Sincronizar ahora" does the same by hand.
2. It takes a lock in Postgres, so there are never two syncs of one user at once.
3. It opens the user's Hevy key, which is stored encrypted ([ADR-0006](adr/0006-hevy-credential-encrypted-per-user.md)).
4. It asks Hevy: what changed since the cursor? The cursor is the start of the last sync that went well, minus 5 minutes.
5. It stores each page raw. An edited workout replaces its exercises and sets. A deleted one is marked as deleted.
6. It moves the cursor, and rebuilds the daily table if something changed.

**Why like this:** Hevy has an API, so the server can ask and does not depend on the phone. The first sync has no cursor, so it reads the whole history.

**What happens when something fails:**

| Failure | What happens |
|---|---|
| Hevy does not answer | Three more tries. If they fail, the cursor does not move, and the next hour asks for the same again |
| Hevy says "too many requests" | It stops at once, because trying again would only make it worse |
| The key is not valid any more | The error is noted. Ajustes shows "Con error", and Inicio says that Hevy is not syncing |
| Two syncs at the same time | The second one gets `409`, or is skipped |

### 3. The scale: the user uploads

*Example: the file of this month.*

1. The user exports a CSV from the scale's app and uploads it in Ajustes.
2. The API checks the session, that the request comes from the web app, and the size: 2 MB at most.
3. It stores the file raw.
4. It finds the columns by their name and reads only 7 metrics. Weight and body fat are ignored, because they already come from Health.
5. In one transaction, it stores the weigh-ins and notes the date of the upload. Then it rebuilds the daily table.
6. It answers with a summary: how many are new, how many it already had, and from when to when.

**Why like this:** the scale's app sends weight and body fat to Health, but not muscle mass and the rest. The API reads the file, and not the browser, so the original is kept and the rules stay in one place.

**What happens when something fails:**

| Failure | What happens |
|---|---|
| It is another file | `422`, and Ajustes says which columns are missing. No weigh-in is stored |
| One row has an impossible date | That row is skipped and counted |
| The same file again | "Ese archivo ya estaba subido. No se guardó nada nuevo." |
| Nobody uploads for 45 days | Ajustes says "Atrasada", and Cuerpo asks for a new file |

### 4. A query: the web asks

*Example: opening Cuerpo in 90 days.*

1. The web reads the period from the address and asks for `GET /body?period=90d`. The browser adds the session cookie.
2. The API looks for the session in Postgres. Without one, it answers `401` and the web shows the login.
3. One function turns "90 days" into dates: whole weeks, Monday to Sunday, and never today, because today is not over.
4. One SQL query reads those days from the daily table.
5. Small functions, without a database, compute averages, gaps and changes.
6. The API answers JSON, and the web draws it.

**Why like this:** the hard work is done when data arrives, not when someone looks. So any period can be asked for, and all the screens read the same table and say the same number.

**What happens when something fails:**

| Failure | What happens |
|---|---|
| A period that makes no sense | The API answers `400`. The web corrects its own address before asking |
| No data in the period | It is not an error. The screen says that there is no data |
| The API does not answer | The screen says so and offers "Reintentar" |
| A rebuild failed before | The data is stored, and the next rebuild repairs the table. Until then, the screen shows the previous figures |

## What went well

- **Looking at real data before the first table.** M1 had no app code. It found that workouts arrive twice, that there can be two weigh-ins in a day, and that a daily average is not the morning weigh-in. Those answers became rules.
- **Security before data.** Login, the token and the backups were a milestone of their own (M3), before any screen with real data.
- **The daily table.** M7 and M8 added periods, stages and the scale without changing the idea.
- **Checking against another calculation.** The six indicators are within 1% of the manual dashboard. The comparison also found a rule that was wrong, and no test could have seen it: the code did what the rule said.
- **Drawing the states before the code.** In M7 and M8, "no data", "error" and "behind" were approved as drawings. Changing a drawing is cheap.
- **One branch per milestone.** The small PRs went to a branch, and only one PR per repo went to production.

## What cost more than expected

- **What other services really do.** Hevy wraps one of its answers in a way that the others do not, and the tests passed because the fake answer had our assumption inside. Health Auto Export needs three automations, not two. Railway's backups need a more expensive plan, so the backup is a script on the Mac.
- **Two sources for the same day.** "The last one to arrive wins" replaced good days of the history. In the end, a date decides who owns each day.
- **A filter that said nothing.** The history import dropped the resting heart rate, because Apple does not say which device measured it. Now the script counts what it drops.
- **The same rule on two screens.** Both used the same function for the best set, but one rounded before and the other after. They named different sets.
- **Inicio was built twice,** and the chart library changed, because the design changed after the first version was built.
- **Keeping the documents true.** At the close of M8, the tech spec still said that the alert was "in M8", and the PRD still said 10 metrics.

**[Itzli]** Which of these cost you the most to understand? Is there one that is not here?

## What I would do differently

These come from the notes. They are proposals, not conclusions. **[Itzli]** Do you agree with each one?

- **Test each endpoint of another service against one real answer** before writing its fake.
- **Settle the design before building the first screen.** From M6b on, the drawings came first.
- **Compare screens with each other, not only each one with its tests.** The report has had that kind of test since M7.
- **Write the command that cleans the raw data again.** The raw layer is there for that, and version 1 ends without it. It was needed once, and a migration did it.
- **Make the first backup before connecting the first source.** In M4, the hourly sync brought real workouts before the first backup existed. Nothing was lost, but the plan said the opposite.

## Numbers

| | Estimate | What happened |
|---|---|---|
| Milestones | 8 | 8 built, the last one not closed yet |
| Time | 23 to 28 sessions, 5 to 7 months | From 2026-12-18 to 2026-12-22 |
| PRs merged, up to the release of M8 | — | 117 in the API and 77 in the web |
| Tests, at the last check | — | More than 900 in the API and more than 1,100 in the web |

**[Itzli]** The calendar says five days, and the plan said months. How many hours did you really spend? What did that speed cost you in understanding? The design has one anti-goal above the rest: a backend that you do not understand.

## The metrics of the PRD

| Metric | Today |
|---|---|
| Comprehension questions answered before merging: 100% | **[Itzli]** The documents do not say. In M8 the partial PRs were reviewed and merged by Claude, with your approval. Did you answer their questions? |
| Production failures that Itzli diagnosed first: 100% | **[Itzli]** The documents do not say |
| Explaining the architecture and the four flows without help | Only you can tick it. The questions below are a test |
| Indicators within 1% of the manual dashboard | Met on 2026-12-21: 6 of 6 |
| The previous day's Health data before 10:00, on 90% of days | Too soon: it needs 4 weeks |
| A Hevy workout in the app in 2 hours or less | The sync runs every hour. **[Itzli]** Did you check it with a real workout? |
| Manual exports | Only the scale's file, about once a month |
| Used 3 days a week or more | Too soon: it needs 4 weeks after M8 |
| At most 200 MXN per month | Still on Railway's trial. The 5 USD plan is due before the trial ends, in mid-January 2027 |

## What version 1 does not do

- No command cleans the raw data again.
- The app has no icon of its own on the home screen of the iPhone. The PRD has it as a "should".
- The theme follows the system. There is no selector.
- How regularly iOS runs the automations over several days is not known yet.

After M8 comes a polish round, without new data ([roadmap](roadmap.md)).

## Can you tell it without help?

Close this document and answer aloud.

1. Why does the iPhone send its data, while the API goes to ask Hevy for its own?
2. The same weigh-in arrives seven days in a row. Which two things keep it from being stored seven times?
3. You delete `daily_summary` by mistake. What did you lose? And if it were `raw_payloads`?
4. Hevy is down for three hours. What does the user see, and what happens when it comes back?
5. Why does the login work on the iPhone only with the API on a subdomain?
6. Cuerpo and the report show a different weight for the same period. Where do you look first?
7. A migration fails in the middle of a deploy. Which version is running?
