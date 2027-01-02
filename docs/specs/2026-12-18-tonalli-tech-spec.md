# Tonalli version 1: technical specification

| Field | Value |
|---|---|
| **Author** | Itzli Molina, with Claude |
| **Status** | Approved |
| **Version** | v1.11 |
| **Updated** | 2027-01-01 |
| **Reviewer** | Itzli Molina (backend, frontend and infra) |
| **PRD** | `docs/specs/2026-12-18-tonalli-prd-v1.md` (v1.10) |
| **Design** | `docs/specs/2026-12-18-tonalli-design.md` (data rules in section 7) |
| **Visual design** | `docs/specs/2026-12-18-tonalli-visual-research.md` and the mockups canvas |
| **ADRs** | `docs/adr/0001` to `0005` (section 20), and `0006` (9.3) |

How to read it: decisions Itzli made say **(decided by Itzli)**. Decisions Claude made with a reasonable value say **(default)**; any of them can be changed in review.

---

## 1. Summary

This document says **how** Tonalli version 1 is built: which pieces exist, where each one runs, how Health, Hevy and Renpho data gets in, how it is stored, how periods are computed and how everything is protected.

In one sentence: a NestJS API on Railway receives and syncs the data, always keeps the original, cleans it with the design's rules and maintains a **daily table** from which every period is computed with SQL. A React web app on Vercel, on the same site as the API (`tonalli.codigo-obsidiana.dev` and `api.tonalli.codigo-obsidiana.dev`), consumes it with a session cookie stored in Postgres.

---

## 2. Context

**Today:** the data lives in three apps that do not connect, and the only view that brings them together is a dashboard built by hand from a 1 GB export. M1 already validated the real formats (design, section 7).

**Technical problem:** data from three sources with different formats and rhythms has to be received without duplicating anything, 11 rules plus the PRD's gap rules have to be applied, and arbitrary periods have to be served fast to the iPhone. On top of that, login has to work on the iPhone, where Chrome and Safari use WebKit and block cross-site cookies.

**What must be true afterwards:** the app updates itself, and every piece is simple enough for Itzli to explain without help (the design's anti-goal).

---

## 3. Technical goals

1. Receive Health Auto Export and the Renpho CSV, and sync Hevy, without duplicates even when the same data arrives several times (rule 10).
2. Store everything received as is, and be able to recompute the full history from there with one command (rule 8).
3. Apply every rule on the server, each with its own test and made-up data.
4. Answer any period, with up to 3 years of history, in under 300 ms (P95) on the server, to meet the PRD's "under 1 s".
5. Make login work in Chrome and Safari on the iPhone and in any desktop browser.
6. No real data reaches the cloud before login, the ingestion token and a restored backup exist (M3).
7. Keep an OpenAPI contract from which the web app generates its types.

## 4. Non-goals

- Multi-user: tables carry `user_id`, but there is no sign-up and no per-user permissions.
- Offline use: the PWA only makes the app installable; it does not cache data.
- High availability, replicas or queues: there is a single API instance.
- API versioning (`/v1`): there is a single client that updates at the same time.
- Version 2 metrics (blood oxygen, temperature, routes, etc.).
- External monitoring with alerts: the in-app source status is enough for version 1.

---

## 5. Proposed solution

### 5.1 Architecture

```
                      iPhone
  ┌──────────────────────┐     ┌──────────────────────────┐
  │ Health Auto Export   │     │ Chrome or Safari (PWA)   │
  │ 3 automations        │     │ tonalli.codigo-obsidiana │
  └──────────┬───────────┘     └────────────┬─────────────┘
             │ POST + Bearer token          │ HTTPS + session cookie
             │                              │ (same site)
             ▼                              ▼
  ┌──────────────────────────────────────────────────────┐        ┌──────────┐
  │ NestJS API (Docker, Railway Hobby)                    │ ─────▶ │ Hevy API │
  │ api.tonalli.codigo-obsidiana.dev                      │ hourly └──────────┘
  │ ingest · sync · rules · daily · reports · auth        │
  └──────────────────────────┬───────────────────────────┘
                             │ TypeORM + hand-written SQL
                             ▼
                  ┌────────────────────┐
                  │ Postgres (Railway) │
                  └────────────────────┘

  Itzli's Mac: full Health export (XML, 1 GB) ──▶ local script that
  summarizes by day ──▶ POST /ingest/health-history (once, in M5)

  Vercel: serves the static web app (React + Vite). It does not proxy the API.
```

### 5.2 Components

| Component | Responsibility | Technology |
|---|---|---|
| `AuthModule` | Login, logout, session, current user | `@nestjs/passport` + `passport-local`, `express-session`, `connect-pg-simple`, `argon2` |
| `IngestModule` | Receive Health Auto Export and the Health history; store the raw data; clean it | Nest, `class-validator` |
| `RenphoModule` | Receive the Renpho CSV from the web app, store the raw data, read and clean it *(M8)* | Nest, `multer` |
| `HevyModule` | Hevy API client, initial load and event-based sync | Node's native `fetch`, `@nestjs/schedule` |
| Rules (`src/rules/`) | Weekly averages, usual range, 7-day average, bars, goal counts, muscle groups, sets, 1RM and summary sentence, as pure functions | TypeScript with no dependencies; imported directly, so there is no Nest module *(M6a)* |
| `DailyModule` | Rebuild `daily_summary` | Hand-written SQL inside a transaction |
| `ReportsModule` | Home, Body, Activity, Workouts, exercise; periods and comparison | Hand-written SQL over `daily_summary` and the workout tables |
| `SettingsModule` | Goals, weight limit, weeks of the alert | Hand-written SQL |
| `StagesModule` | Stages *(M7)* | Hand-written SQL |
| `SourcesModule` | The state of each source *(M8)* | Hand-written SQL, and a pure function for the state |
| `DataModule` | Full deletion *(M8)* | Hand-written SQL inside a transaction |
| `HealthModule` | `GET /health` (already in the M2 plan) | Nest |
| Web | Screens, period, charts, PWA | React 19, Vite, Tailwind 4, Código Obsidiana tokens, shadcn `Chart` (Recharts) |
| History script | Stream the XML and send daily summaries | Node, `sax`, in `tonalli-api/scripts/` |

### 5.3 How one data point flows (example: the 5 am weigh-in)

```mermaid
sequenceDiagram
    participant R as Renpho → Health
    participant H as Health Auto Export
    participant A as API
    participant D as Postgres
    R->>H: weight 72.1 kg, 04:52 -0600
    H->>A: POST /ingest/health-auto-export (Bearer)
    A->>A: validates token and size
    A->>D: INSERT raw_payloads (body hash)
    alt same hash already exists
        A-->>H: 200 { duplicate: true }
    else new
        A->>A: parses, applies date and source rules
        A->>D: UPSERT body_measurements (in a transaction)
        A->>D: UPDATE source_status (health)
        A->>D: rebuild daily_summary
        A-->>H: 200 { stored: n }
    end
```

---

## 6. Domain and session on the iPhone

**Decision (decided by Itzli):** the API lives on `api.tonalli.codigo-obsidiana.dev`, with Railway Hobby from the start of M3. The roadmap already moved to Hobby before M4; this moves it one milestone earlier (about 5 USD).

**Why it works:** `tonalli.codigo-obsidiana.dev` and `api.tonalli.codigo-obsidiana.dev` are different *origins* but the same *site* (they share `codigo-obsidiana.dev`). WebKit only blocks cross-site cookies, so an API cookie sent from the web app is first-party.

**Session cookie `tonalli.sid`:**

| Attribute | Value | Why |
|---|---|---|
| `HttpOnly` | yes | JavaScript cannot read it (protects against XSS) |
| `Secure` | yes | HTTPS only |
| `SameSite` | `Lax` | Same site, so it is sent; blocks sends from other sites |
| `Domain` | not set | Only for `api.tonalli…`, not for all of `codigo-obsidiana.dev` |
| Lifetime | 30 days, renewed on every use **(default)** | Daily use on the phone without signing in again |

**CORS:** the API only accepts the origin `https://tonalli.codigo-obsidiana.dev` (and `http://localhost:5173` in development), with `credentials: true`. The web app calls with `credentials: 'include'`.

**Requests that change data (CSRF):** `SameSite=Lax` does not protect against another subdomain of the same site. Since the subdomains of `codigo-obsidiana.dev` belong to Itzli, the risk is low, but a cheap defense is added **(default)**: on `POST`, `PUT`, `PATCH` and `DELETE` with a session, the API requires the `Origin` header to be exactly the web app's. Health Auto Export does not use the cookie and is outside this rule.

**DNS:** a `CNAME api.tonalli` record → the domain Railway provides, at GoDaddy. The web app on Vercel already uses `tonalli` (configured in M2).

**Local development:** web app on `localhost:5173` and API on `localhost:3000`. Both are `localhost`, so they are also the same site; the cookie uses `Secure=false` only when `NODE_ENV=development`.

---

## 7. Authentication

**Decision (decided by Itzli):** session stored in Postgres, not a JWT.

- **Login:** `POST /auth/login` with email and password. `passport-local` checks the password with `argon2.verify`. If it is correct, `express-session` creates the session, stores it in the `user_sessions` table (`connect-pg-simple`) and sends the cookie with an opaque id.
- **Every request:** a global guard (`SessionAuthGuard`) checks that there is a session, except on routes marked `@Public()` (`/health`, `/auth/login`) and on ingestion routes, which use their own token guard.
- **Logout:** `POST /auth/logout` deletes the session row. Ending every session = deleting the user's rows (a command, not a screen).
- **Creating the user:** `pnpm user:create --email …` asks for the password in the terminal and stores the hash. There is no public sign-up.
- **Password:** argon2id with the `argon2` library's default parameters **(default)**. Minimum 12 characters.
- **Attempt limit:** `@nestjs/throttler`, 5 login attempts per minute per IP **(default)**; responds 429 `RATE_LIMITED`.
- **Session secret:** `SESSION_SECRET` in Railway variables, at least 32 random bytes.

**Health Auto Export token:** `Authorization: Bearer <token>` header configured in all three automations. The API only stores the token's SHA-256 in `HAE_TOKEN_SHA256` and compares with `crypto.timingSafeEqual`. To rotate it: new token in the app, new hash in Railway. The same token protects `POST /ingest/health-history`.

---

## 8. Data model

Three layers, in this order: **raw** (what arrived, untouched) → **clean** (one record per real thing, no duplicates) → **derived** (`daily_summary`, recomputable). Nothing in the derived layer is edited by hand.

Conventions **(default)**: `uuid` keys with `gen_random_uuid()`; times in `timestamptz` (UTC); the local day in `date`, computed in America/Mexico_City (rule 4); `created_at` and `updated_at` on every clean table; hand-written TypeORM migrations, never `synchronize`.

### 8.1 User, session and settings

```sql
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  password_hash text NOT NULL,            -- argon2id
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- connect-pg-simple's table (its official schema)
CREATE TABLE user_sessions (
  sid    varchar PRIMARY KEY,
  sess   json NOT NULL,                   -- includes passport.user = users.id
  expire timestamp(6) NOT NULL
);
CREATE INDEX user_sessions_expire_idx ON user_sessions (expire);

CREATE TABLE user_settings (
  user_id           uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sleep_goal_min    int     NOT NULL DEFAULT 420,     -- 7 h
  steps_goal        int     NOT NULL DEFAULT 10000,
  weight_limit_kg   numeric(5,2),                  -- null until the user sets one (M6a)
  alert_weeks       int     NOT NULL DEFAULT 3 CHECK (alert_weeks BETWEEN 2 AND 8),  -- added in M8
  theme             text    NOT NULL DEFAULT 'system' CHECK (theme IN ('system','light','dark')),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE stages (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('deficit','transition','maintenance','other')),
  starts_on  date NOT NULL,
  ends_on    date,                        -- null = still open
  note       text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= starts_on),
  -- "one at a time": Postgres prevents two stages from overlapping
  CONSTRAINT stages_no_overlap EXCLUDE USING gist (user_id WITH =, daterange(starts_on, ends_on, '[]') WITH &&)
);
```

`kind` is a generic category. All the bands have the same color, so in M7 it changes nothing on screen *(changed 2026-12-21, before: it decided the color)*. Every write takes a lock per user first, so two at once give an overlap error and not a deadlock. The name of each stage is written by the user in the app and lives only in the database, never in the repo.

### 8.2 Raw

```sql
CREATE TABLE raw_payloads (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source       text NOT NULL CHECK (source IN
               ('health_auto_export','health_history','hevy','renpho_csv')),
  kind         text NOT NULL,             -- 'aggregated' | 'samples' | 'workout' | 'event' | 'csv' | 'day_batch'
  content_sha256 char(64) NOT NULL,
  body         jsonb,                     -- JSON as is
  body_text    text,                      -- CSV as is
  received_at  timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  error        text,                      -- null if processed fine
  UNIQUE (user_id, source, content_sha256),
  CHECK ((body IS NULL) <> (body_text IS NULL))
);
```

The `UNIQUE` on the hash is the first line of defense for rule 10: the same submission twice does not get in twice. The 1 GB XML does **not** go here: it stays on the Mac (design, section 7); what goes in are the daily summaries the script sends.

### 8.3 Clean: Health and Renpho

```sql
-- Values Health Auto Export sends already aggregated by day, and those the script extracts from the XML
CREATE TABLE daily_metric_values (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day            date NOT NULL,
  metric         text NOT NULL CHECK (metric IN
                 ('steps','active_kcal','basal_kcal','exercise_min',
                  'resting_hr','hrv_sdnn','vo2max')),
  value          numeric NOT NULL,
  origin         text NOT NULL CHECK (origin IN ('hae_aggregate','xml_watch')),
  raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day, metric)
);

-- Weight, body fat and lean mass, non-aggregated (about 2 per day)
CREATE TABLE body_measurements (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  metric         text NOT NULL CHECK (metric IN ('weight_kg','body_fat_pct','lean_mass_kg')),
  measured_at    timestamptz NOT NULL,
  local_day      date NOT NULL,
  value          numeric(6,2) NOT NULL,
  source_name    text NOT NULL,           -- e.g. 'RENPHO Health'
  raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, metric, measured_at)
);

CREATE TABLE sleep_nights (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  wake_day       date NOT NULL,           -- rule 11: counts for the day you wake up
  sleep_start    timestamptz NOT NULL,
  sleep_end      timestamptz NOT NULL,
  asleep_min     int NOT NULL,
  core_min       int, deep_min int, rem_min int, awake_min int,
  origin         text NOT NULL CHECK (origin IN ('hae_aggregate','xml_watch')),  -- added in M5
  raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, wake_day)
);

-- What the Renpho CSV has. Health has the last three too, often later: the day picks between them (8.6, rule 9).
CREATE TABLE renpho_measurements (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  measured_at    timestamptz NOT NULL,
  metric         text NOT NULL CHECK (metric IN
                 ('visceral_fat','body_water_pct','muscle_mass_kg','bone_mass_kg',
                  'protein_pct','bmr_kcal','metabolic_age',
                  'weight_kg','body_fat_pct','lean_mass_kg')),  -- these three added 2027-01-01
  value          numeric(7,2) NOT NULL,
  raw_payload_id uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, measured_at, metric)
);

-- Deleting a raw payload looks up its references: each one has its index (M8).
CREATE INDEX body_measurements_raw_payload_idx ON body_measurements (raw_payload_id);
CREATE INDEX daily_metric_values_raw_payload_idx ON daily_metric_values (raw_payload_id);
CREATE INDEX sleep_nights_raw_payload_idx ON sleep_nights (raw_payload_id);
CREATE INDEX renpho_measurements_raw_payload_idx ON renpho_measurements (raw_payload_id);
```

The rows of `renpho_measurements` come only from the CSV upload (9.4). A newer file updates the value of a weigh-in it repeats *(M8)*.

`origin` in `daily_metric_values` and `sleep_nights` records where each day came from: the XML (watch only, history) or Health Auto Export (Apple's aggregate, day to day). The difference measured in M1 is under 0.2%. If a day arrives both ways, the day decides: the XML wins up to 2026-12-17 and Health Auto Export from 2026-12-18, and the other source only fills what the winner does not have. Health Auto Export workouts that started before 2026-12-18 are left out, because the XML already has them under other ids. *(Changed 2026-12-21. The first rule, "Health Auto Export always wins", let its 7-day resend replace history days.)* The size of the resend window does not matter: rows are matched by day, instant or Health id, never by window. The date is one constant because there is one user with one history import; with more users it would have to be stored per user.

### 8.4 Clean: workouts

```sql
CREATE TABLE workouts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  origin          text NOT NULL CHECK (origin IN ('apple_health','hevy')),
  external_id     text NOT NULL,          -- Health id or Hevy id
  activity_type   text NOT NULL,          -- 'strength','walking','elliptical','running',...
  title           text,                   -- Hevy title
  source_name     text,                   -- 'Hevy', 'Workout', ...
  started_at      timestamptz NOT NULL,
  ended_at        timestamptz NOT NULL,
  local_day       date NOT NULL,
  active_kcal     numeric(7,1),
  avg_hr          numeric(5,1),
  max_hr          numeric(5,1),
  merged_into_id  uuid REFERENCES workouts(id) ON DELETE SET NULL,  -- Health copy → its Hevy workout
  deleted_at      timestamptz,            -- deleted in Hevy
  raw_payload_id  uuid REFERENCES raw_payloads(id) ON DELETE SET NULL,
  UNIQUE (user_id, origin, external_id)
);
CREATE INDEX workouts_user_day_idx ON workouts (user_id, local_day);
CREATE INDEX workouts_raw_payload_idx ON workouts (raw_payload_id);

CREATE TABLE exercise_templates (
  id                text PRIMARY KEY,       -- Hevy id
  title             text NOT NULL,
  primary_muscle    text NOT NULL,
  secondary_muscles text[] NOT NULL DEFAULT '{}',
  equipment         text,
  is_custom         boolean NOT NULL DEFAULT false
);

CREATE TABLE workout_exercises (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_id   uuid NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  position     int NOT NULL,
  template_id  text NOT NULL REFERENCES exercise_templates(id),
  notes        text,
  UNIQUE (workout_id, position)
);

CREATE TABLE workout_sets (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workout_exercise_id uuid NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
  position            int NOT NULL,
  set_type            text NOT NULL,      -- 'normal','warmup','dropset','failure'
  weight_kg           numeric(6,2),
  reps                int,
  duration_s          int,
  distance_m          numeric(8,1),
  rpe                 numeric(3,1),
  UNIQUE (workout_exercise_id, position)
);

-- What the app counts as a workout: no merged copies, no deleted ones
CREATE VIEW effective_workouts AS
  SELECT * FROM workouts WHERE merged_into_id IS NULL AND deleted_at IS NULL;
```

When Hevy edits a workout, its `workout_exercises` and `workout_sets` are deleted and inserted again in the same transaction **(default)**: it is simpler than comparing set by set, and the raw layer keeps the previous version.

### 8.5 Source status and sync

```sql
CREATE TABLE source_status (
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source         text NOT NULL CHECK (source IN ('health','hevy','renpho')),
  last_data_at   timestamptz,             -- last data received (not "last weigh-in")
  last_run_at    timestamptz,             -- last sync that ran (Hevy)
  last_error     text,
  last_error_at  timestamptz,
  cursor         timestamptz,             -- Hevy: fetch events since when
  PRIMARY KEY (user_id, source)
);
```

The state is computed on read, not stored. `GET /sources` *(M8)* gives one of four for each source: `never` (nothing received yet), `error` (the last attempt failed; the next success clears it), `behind`, or `ok`. Behind is Health with `last_data_at` older than 36 h, Hevy with `last_run_at` older than 24 h, and Renpho with `last_data_at`, its last upload, older than 45 days (PRD). The mark in Home is only for Health and Hevy: the scale is uploaded by hand, so it shows only in Settings and Body.

### 8.6 Derived: the daily table

**Decision (decided by Itzli):** a daily table that gets rebuilt; periods are computed with SQL over it.

```sql
CREATE TABLE daily_summary (
  user_id           uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day               date NOT NULL,
  -- body (rule 1: first weigh-in from 04:00 to 12:00 local, or else the first after midnight, in body_measurements or renpho_measurements; on a tie, Health's)
  weight_kg         numeric(5,2),
  body_fat_pct      numeric(4,1),
  lean_mass_kg      numeric(5,2),
  -- muscle and visceral fat only from the Renpho CSV, same rule 1 by the local day of measured_at; fat mass from the two columns above (added in M8)
  muscle_mass_kg    numeric(5,2),
  fat_mass_kg       numeric(5,2),         -- round(weight_kg * body_fat_pct / 100, 2), null if either is missing
  visceral_fat      numeric(4,1),
  -- activity (rule 2)
  active_kcal       numeric(7,1),
  basal_kcal        numeric(7,1),
  total_kcal        numeric(7,1),         -- basal + active, null if either is missing
  steps             int,
  exercise_min      int,
  -- sleep (rule 11) and fitness
  sleep_min         int,
  resting_hr        numeric(5,1),
  hrv_sdnn          numeric(5,1),
  vo2max            numeric(4,1),
  -- workouts (rule 7 and the PRD's strength session definition)
  workouts          int NOT NULL DEFAULT 0,
  strength_sessions int NOT NULL DEFAULT 0,
  -- gaps: was the watch worn? true with a resting heart rate or HRV value (only the watch measures them)
  has_watch_data    boolean NOT NULL DEFAULT false,
  rebuilt_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
```

An upload of the scale CSV rebuilds the table like any ingestion, and the first day with data also counts `renpho_measurements` *(M8)*.

There is no `stage_id` *(decided in the M7 design; before: M7 added it)*: stages are few and never overlap, so their dates find the stage of a day when it is asked for, and editing a stage rebuilds nothing.

Fill rules:
- **Null means "no data", 0 is a value.** `steps` stays null if the watch sent nothing that day; `workouts` is 0 if you did not train. That meets the PRD ("no data and zero are different things").
- **The current day has its row too** *(changed 2026-12-26; before, it was never written)*: the rebuild goes up to today in Mexico City time, and each ingestion writes it again. Whoever reads whole days stops at yesterday (rule 3).
- **`rebuildDays(userId, from, to)`** deletes and recomputes those days in a single transaction, with one `INSERT … SELECT` that joins a subquery per block of metrics. A lock per user makes two rebuilds take turns. An ingestion or sync that brings changes rebuilds from the first day with data (`rebuildAll`), and the hourly sync completes today if it is missing *(changed 2026-12-21: rebuilding only the touched days missed workouts moved to another date and days that ended after their last sync)*; the `pnpm daily:rebuild --all` command does the same by hand. It reads the clean tables. `pnpm raw:replay --all` cleans `raw_payloads` again first (rule 8, `docs/runbooks/raw-replay.md`).
- Weekly averages, 7-day moving averages and the alert streak are **not** stored: they come from this table on every query (section 10).

Expected size: about 365 rows per year. With 3 years, ~1,100 rows: any period query is instant, with no extra indexes beyond the key.

### 8.7 Full deletion

`DELETE /data` requires the body `{ "confirm": "BORRAR TODO" }`, exactly and with no other field, matching what the screen asks the user to type. It answers 204, also when there is nothing left to delete.

In one transaction, under the same lock as the daily rebuild (so a rebuild running at the same time cannot write old days back), it deletes the user's rows in `body_measurements`, `daily_metric_values`, `sleep_nights`, `renpho_measurements`, `workouts` (with their exercises and sets), `daily_summary`, `source_status` and `raw_payloads`. The log gets the row counts only.

While a Hevy sync of the user is running, it answers `409 SYNC_IN_PROGRESS` and deletes nothing: the sync would save its cursor afterwards, and the history would not come back. It tries the sync's lock and does not wait, because a backfill can take minutes.

It keeps `users`, `user_sessions`, `user_settings`, `stages`, the Hevy connection (`hevy_connections`) and `exercise_templates` (the exercise catalog, shared by all users).

What comes back afterwards:

- **Hevy:** the sync cursor is in `source_status`, so it goes too, and the next sync is a backfill of the whole workout history. To keep it empty, disconnect Hevy first.
- **Health Auto Export:** the iPhone automations keep sending what is new.
- **The one-time history imports** (Health history and early weigh-ins) and the scale CSV: they do not come back on their own. The imports have to be run again by hand, and the CSV uploaded again.

---

## 9. Ingestion and sync

Every ingestion follows the same steps: **validate → store raw → clean with upserts → update the source status → rebuild the daily table**. The raw data is stored in its own transaction before cleaning, so a parsing error does not lose what was received.

### 9.1 Health Auto Export (day to day)

- `POST /ingest/health-auto-export`, with the token from section 7. Body limit: 5 MB on this route **(default)**; other routes use Express's (100 KB).
- Three automations (design, section 7), all to this route with the same token. Each REST automation exports a single data type, so workouts get their own: the daily aggregate (Health Metrics: steps, active and basal energy, exercise minutes, sleep, resting HR, HRV, VO2max), the samples one (Health Metrics, non-aggregated: weight, body fat %, lean mass) and the workouts one (Workouts, without route data). A body carries `data.metrics` or `data.workouts`, never both; the route accepts either and treats a missing key as empty.
- Date parsing: format `yyyy-MM-dd hh:mm:ss a Z`, accepting the U+202F space before `am/pm`. A single parser (`parseHaeDate`) with tests for both spaces.
- Metrics not on the list are ignored and logged by name, without an error, in case the automation was configured with too much.
- Energy is stored in kcal. A value in kJ is divided by 4.184; a metric in any other unit is ignored and logged. *(M5: the first real export was compared with the Health app and matches.)*
- Workouts: upsert by `(user_id, 'apple_health', Health id)`. The type comes from `activities[0].activityType`, because `name` is localized; traditional and functional strength training are stored as `strength`, Hevy's value. One SQL statement, `mergeHealthCopies`, fills `merged_into_id` when `source_name = 'Hevy'`, the type is strength and a Hevy workout overlaps in time (rule 7). Ingestion and the Hevy sync both run it, so the order of arrival does not matter, and a workout deleted in Hevy is unmerged.
- **Which user:** the token is not tied to a user. Ingestion writes for the only row in `users`; with zero or several it answers `500 INGEST_USER_UNRESOLVED` and stores nothing. A token per user waits for a second user.
- Response: `200 { stored, duplicate }`. A body is a duplicate only if the same one was already cleaned (`processed_at`); one that was stored but not cleaned is cleaned when it comes again. There is no transaction around the cleaning: each upsert can run twice. Format error: `422 INVALID_PAYLOAD`; the raw row keeps the `error` and the source gets `last_error`.
- **When it runs:** iOS decides. Every run sends the last 7 days again, so a missed run is covered by the next one inside that window. One automatic run is confirmed (2026-12-21); how regularly iOS runs them over several days is not known.

### 9.2 Health history (once, in M5)

The 1 GB XML is not uploaded. A script in `tonalli-api/scripts/import-health-history.ts` runs on the Mac:

1. Reads `exportar.xml` (`export.xml` with the iPhone in English) as a stream with `sax` (never fully in memory).
2. Filters by `--from` and `--until` (2025-09-03 to 2026-12-17, the day before the cutover in 8.3) and only the metrics in section 7. Weigh-ins (weight, body fat, lean mass) use `--weigh-ins-from` instead of `--from` (2025-08-29: the scale started before the watch); it defaults to `--from` and cannot be later. Daily metrics come from the Apple Watch only (rule 2, history): `device` contains `model:Watch`. Resting heart rate and VO2max may come without `device`, and are accepted. Sleep has no `device`: only the watch writes stages, so `InBed` is left out. Weigh-ins count from any source. What it drops for its unit or for having no device is counted and printed in the dry run.
3. Groups by local day and builds one-month batches: daily values, weigh-ins, sleep nights and workouts. XML workouts have no id, so theirs is `xml:` plus a hash of type, start and source, the same on every run.
4. With `--api`, sends each batch in month order to `POST /ingest/health-history` with the Health Auto Export token, read from `TONALLI_INGEST_TOKEN`. It stops at the first answer that is not 200 and does not retry. The API treats each batch as a `day_batch` raw payload and uses the same upserts.

It can run twice without duplicating (rule 10): an identical month answers `duplicate`, a changed one updates its rows. `--dry-run` sends nothing and prints monthly totals to compare against the manual dashboard. Imported on 2026-12-20, and again on 2026-12-21 to add the resting heart rate and VO2max that the first version dropped. The weigh-ins from 2025-08-29 to 2025-09-02 were left out by the first `--from`; `--weigh-ins-from` (2026-12-21) adds them by resending August and September. Steps: [runbook](../runbooks/health-history-import.md).

### 9.3 Hevy

*Updated 2026-12-20 with what M4 built (plan `docs/plans/2026-12-19-m4-hevy-sync.md`).*

- **Credential:** each user's key in `hevy_connections`, encrypted with AES-256-GCM under `ENCRYPTION_KEY`, set from the web app (ADR-0006). No `HEVY_API_KEY` variable.
- `HevyClient` with native `fetch` and the `api-key` header. `pageSize` is 10 for workouts and events and 100 for templates. It retries 3 times (1 s, 4 s, 16 s) **only on 5xx and network errors**. A 429 is not retried: Hevy's window is 5 minutes and sends no `Retry-After`, so the run stops, records `RATE_LIMITED` and the next run continues.
- **Initial load:** when there is no cursor, the first run reads every page of the exercise catalog and then of workouts. There is no separate command.
- **Change-based:** an `@Cron('23 * * * *')` job (hourly, at an odd minute, as Hevy asks) fetches events since the cursor. `updated` events replace the workout with its exercises and sets; `deleted` events fill `deleted_at`. A workout that references an unknown exercise fetches that template first.
- **Cursor:** the start time of the last run that finished without errors, minus 5 minutes of overlap. Upserts make the overlap harmless. A failed run leaves the cursor and records `last_error`.
- **Raw first:** every Hevy page goes to `raw_payloads` before mapping, so a mapping bug can be fixed and replayed.
- **One run at a time:** a session advisory lock (`pg_try_advisory_lock(hashtext('hevy-sync:' || user_id))`) on a dedicated connection. If the lock is taken, `POST /sync/hevy` answers 409 `SYNC_IN_PROGRESS` and the cron skips that user.
- **Inside the API, not a separate service:** a single always-on instance is enough. A Railway cron service would be another deployment to maintain.
- **Not used yet:** Hevy's per-workout webhooks. They only cover new workouts, so events are still needed for edits and deletions.
- Measured on 2026-12-20: the backfill of the whole history took about 2 seconds.

### 9.4 Renpho CSV

*Updated in M8 (design `docs/specs/2026-12-22-m8-design.md`, section 5).*

- `POST /renpho/csv`, `multipart/form-data`, one file in the field `file`, of up to 2 MB, with a session and the `Origin` check. It is not under `/ingest/`: that prefix is public, takes the Health token and skips the `Origin` check.
- A file that is not UTF-8 text, or has a NUL character, is rejected and leaves no raw row. Any other file is stored as raw data in `body_text`, and only the columns of the `renpho_measurements` table are read, by header name. The headers of weight, body fat and lean mass are optional *(added 2027-01-01)*: a file without them is accepted.
- The same file again is not read: it answers `duplicateFile: true`, clears the error of the source if it had one, and does not move `last_data_at`. A file that failed before is read again.
- A row is skipped and counted in `rowsSkipped` when its date or time is bad, when it is before 2015 or more than one day ahead of now, or when none of its values can be used. A row with only a weight is a weigh-in.
- Response: `200 { rowsRead, rowsSkipped, stored, duplicate, from, to, duplicateFile }`. `stored` and `duplicate` count weigh-ins; `from` and `to` are local days. The Settings screen shows it in words.
- Errors: `413 PAYLOAD_TOO_LARGE`, and `422 INVALID_PAYLOAD`: a file that is not text, one with missing headers (named in `details`), or one without any weigh-in that can be read (no `details`). A failure records `last_error` for the source `renpho`.

---

## 10. Rules and calculations

Each rule is a pure function in `src/rules/`, tested on its own with made-up data, or lives in SQL when it reads well there, with an integration test against Postgres. The services of `ReportsModule` read the days with one query and apply the functions.

| Rule | Where it lives | How |
|---|---|---|
| 1. Morning weigh-in | `rebuildDays` SQL | `DISTINCT ON (day, metric) … WHERE measured_at local < 12:00 ORDER BY measured_at local < 04:00, measured_at`, over Health and the scale CSV together |
| 2. Steps and energy | Ingestion | Day to day from the Health Auto Export aggregate; history from the watch only |
| 3. Current day excluded | Inicio, and the periods by weeks | The range ends yesterday (Mexico City). In a period by days it is shown, and `countedDays()` leaves its steps and energy out of the averages (M7 design, 13) |
| 4. Time zone | `toLocalDay()` | `America/Mexico_City`; the original UTC is stored |
| 5. Fixed goals | `user_settings` | Read on every report |
| 6. Weight limit alert | `weightAlert()` | Complete Mon-Sun weeks with ≥1 weigh-in; a streak of `alert_weeks` weeks with average > limit; weeks without weigh-ins neither count nor break it |
| 7. Workout merging | Ingestion (Health and Hevy) | Time overlap, `merged_into_id` |
| 8. Always raw | `raw_payloads` | Every body is stored before it is cleaned |
| 9. Renpho without duplicates | `rebuildDays` SQL | One table per source; the first weigh-in of the morning across both, and Health's on a tie |
| 10. Repeatable | Raw hash + upserts by natural key | — |
| 11. Sleep | Ingestion | Dated by the wake-up day |
| Weight week | `weeklyAverages()` | ≥1 weigh-in counts; <3 carries `lowConfidence: true` |
| 7-day moving average | `movingAverage7()` | `null` if fewer than 4 days with data in the window |
| Activity bars | `activityBars()` | The 90 days as 9 weekly averages and then 27 daily bars. Weeks count from the first day, not from Monday; `null` with fewer than 4 days with data |
| Goal counts | `goalCount()` | Days that reach the goal, the goal itself included, out of the days with data |
| Usual range | `usualRange()` | The middle half of the 13 weeks of `/body`: percentiles 25 and 75 of the weeks with data, interpolated, one decimal. `null` with fewer than 4 *(changed in M6b; before: lowest to highest week)* |
| Gaps | `weeklySeries()`, `ActivityService` | Runs of days or weeks without data come out as named `gaps` |
| Strength session | `rebuildDays` | Effective Hevy workout, or a watch strength workout on a day without Hevy *(changed 2026-12-21, before: only until 2026-04-18)*. Cardio (walking, dance, elliptical…) never counts |
| Kind of workout | `activityKind()` | Strength, cardio (a closed list of types) or other; a new type is other |
| Orphan copies | `NOT_ORPHAN_COPY` | A Health workout written by Hevy, without its Hevy workout, is not listed and does not count |
| Sets per muscle group | `muscleGroup()`, `setShares()` | `normal` and `failure` sets. Hevy's muscles go into six groups plus other. A set counts once per group: 1 if the primary muscle is in it, or else 0.5 *(changed in M6b; before: 0.5 for each secondary muscle)*. Divided by 13 complete weeks, or fewer if the first Hevy workout is more recent |
| Best set | `bestSet()` | Highest weight × reps, then the heaviest. Without weight: most reps, then the longest. Warm-ups never count |
| Tonnage | `volumeKg()` | Weight × reps of every set, warm-ups included; `null` when no set has both. Assisted exercises add their weight too, although it is the help of the machine **(decided by Itzli 2026-12-21)**: the totals must match Hevy's |
| 1RM | `epley()` | `weight × (1 + reps / 30)`, only sets with 1 to 15 reps *(changed 2026-12-21, before: 10)* |
| Exercise records | `ExerciseService` | Heaviest weight, 1RM and best set of the whole history, without warm-ups; each keeps the first day it was reached. In the chart, a session is a record when its 1RM is above every earlier one; the first is not. Exact weights decide within a session, weights rounded to one decimal between sessions |
| Comparison (M7) | One function for the screens and the report | Average of the days with data; workouts and sets, per week. The change is the difference of the two rounded figures |
| Enough data (M7) | Same place | `min(4, ceil(N / 2))` of the `N` weeks of each side. A week has data with 1 day of weight, body fat, VO2max or any of the three scale figures of the report *(M8)*, and with 4 of the other metrics of the watch; for workouts and sets, from the start of their history on, 0 included |
| Total sets (M7) | Same place | `normal` and `failure` sets, each one once |
| Summary sentence | `summarySentence()` | Fixed Spanish templates (user-facing text), no AI |

**Periods (M7):** one `PeriodQuery`, used by `/body`, `/activity`, `/training`, `/exercises/:templateId` and `/report`. Until M7 each route has the fixed windows of 11.3, which are what they answer without parameters.

```
?period=7d|30d|90d|ytd|all|custom         (90d by default)
&from=YYYY-MM-DD&to=YYYY-MM-DD            (only with custom)
&compare=previous|none                    (none by default; only /body, /activity and /training)
```

*(Changed 2026-12-21. Before: `previous` by default, and also `compare=custom` and `compare=stage`. Stages are compared in `GET /report`.)*

One function turns the query and `asOf` into closed ranges, and the API returns them. Comparisons and weekly charts use complete weeks, Monday to Sunday: 7, 30 and 90 days are the last 1, 4 and 13. The previous period is the same number of weeks right before. `ytd` and `all` compare their first week with data with their last one, metric by metric. The daily charts reach yesterday. Exact ranges and examples: [M7 design](2026-12-21-m7-design.md), sections 5 and 6.

---

## 11. API contract

Every route except `/health`, `/auth/login` and the ingestion routes requires a session. Responses use `camelCase`, day dates as `YYYY-MM-DD` and times in ISO 8601 with a time zone. Swagger publishes the contract and `pnpm openapi:export` writes `openapi.json` (M2 plan, task 6).

### 11.1 Routes

| Method and route | Purpose | Milestone |
|---|---|---|
| `GET /health` | Status of the API and the database | M2 |
| `POST /auth/login` · `POST /auth/logout` · `GET /auth/me` | Session | M3 |
| `POST /ingest/health-auto-export` | Day-to-day data (token) | M5 |
| `POST /ingest/health-history` | History batches (token) | M5 |
| `POST /renpho/csv` | Upload the Renpho CSV | M8 |
| `POST /sync/hevy` | Trigger the sync by hand | M4 |
| `GET /home` | Home: 6 indicators, 12 weeks of weight, sentence, stale sources and the weight limit alert *(the alert since M8)* | M6a |
| `GET /body` | Weekly weight and body fat; the stages *(since M7)*; body composition and the latest scale analysis *(since M8)* | M6b |
| `GET /activity` | Energy, steps, sleep, fitness, 14-day table (11.3) | M6a |
| `GET /training` | Workouts per month, sets per muscle group and the state of Hevy *(replaces `/workouts/monthly` and `/training/muscle-volume`: one screen, one request)* | M6b |
| `GET /workouts?after=<id>` · `GET /workouts/:id` | List, 20 at a time, and detail | M6b |
| `GET /exercises/:templateId` | Progression, 1RM, tonnage and records | M6b |
| `GET /settings` · `PUT /settings` | Goals, weight limit, theme, and the weeks of the alert *(since M8)* | M6a |
| `GET/POST /stages` · `PATCH/DELETE /stages/:id` | Stages | M7 |
| `GET /report` | 13 metrics before, now and their change: by period, two stages, or a stage with its first week | M7 |
| `GET /sources` | Status of each source | M8 |
| `DELETE /data` | Full deletion | M8 |
| `GET /data` | What is stored of each source: how much, from which day to which. Health counts days, Hevy workouts, the scale weigh-ins ([polish design](2026-12-22-polish-design.md), 10.1) | Polish |

### 11.2 Shape of a series with gaps

Every series uses the same shape, so the web app draws gaps the same way everywhere:

```json
{
  "range": { "from": "2026-09-01", "to": "2026-11-30" },
  "points": [
    { "date": "2026-09-01", "value": 72.4, "lowConfidence": false },
    { "date": "2026-09-08", "value": null },
    { "date": "2026-09-15", "value": 72.0, "lowConfidence": true }
  ],
  "gaps": [
    { "from": "2026-09-08", "to": "2026-09-14", "kind": "no_weigh_ins", "label": "Sin pesajes, 1 semana" }
  ]
}
```

`value: null` means "no data" and the web app never draws a line through it. `label` is user-facing text, so it is in Spanish. `kind` is `no_weigh_ins` (weight and body fat) or `no_watch_data`. `lowConfidence` comes only in weekly series. The 7-day averages have no named gaps: there, null means fewer than 4 days with data.

### 11.3 Reports

`GET /home`:

```json
{
  "asOf": "2026-12-17",
  "indicators": {
    "weight":   { "value": 72.1, "unit": "kg", "asOf": "2026-12-15", "stale": false,
                  "comparison": { "status": "ok", "previous": 72.6, "delta": -0.5, "window": "4w" } },
    "bodyFat":  { "value": 24.3, "unit": "%", "asOf": "2026-12-15", "stale": false,
                  "comparison": { "status": "no_data_to_compare", "previous": null, "delta": null, "window": "4w" } },
    "energy":   { "value": 2410, "unit": "kcal", "comparison": { "status": "ok", "previous": 2350, "delta": 60, "window": "30d" } },
    "sleep":    { "value": 412, "unit": "min", "goal": 420 },
    "steps":    { "value": 11840, "unit": "steps", "goal": 10000 },
    "strength": { "value": 9, "unit": "sessions", "comparison": { "status": "ok", "previous": 11, "delta": -2, "window": "month" } }
  },
  "marginToLimitKg": 7.9,
  "summary": "Bajaste 0.5 kg en cuatro semanas. Llevas 9 sesiones de fuerza este mes.",
  "weightAlert": null,
  "staleSources": []
}
```

The response also has `weightLimitKg` and `weightSeries` (the last 12 complete weeks, shape of 11.2) *(M6a)*. `usualRange` moved to `GET /body` in M6b.

The numbers are made up. `summary` is user-facing text, so it is in Spanish. `weightAlert` is `null` when it does not apply, or without a weight limit. When it applies: `{ "weeksAbove": 3, "limitKg": 80.0, "since": "2026-11-23" }`, where `since` is the Monday of the first week of the streak; the web app writes the text *(M8; before, it was always `null`)*.

`GET /activity` *(M6a)* covers the 90 days that end on `asOf`:

| Fields | What they are |
|---|---|
| `activeKcal`, `steps`, `sleep` | One value per day, shape of 11.2 |
| `activeKcalBars`, `stepsBars`, `sleepBars` | The same days as 36 bars `{ from, to, value }`: 9 weekly averages, then 27 days (section 10) |
| `totalKcalAvg7`, `stepsAvg7`, `sleepAvg7` | 7-day averages, shape of 11.2 |
| `stepsGoal`, `sleepGoalMin` | The user's goals |
| `stepsGoalDays`, `sleepGoalNights` | `{ reached, withData }` |
| `fitnessMonthly` | 12 months of `vo2max`, `restingHr`, `hrvSdnn` and `sleepMin`, oldest first |
| `last14` | The last 14 days, oldest first; a day without data is there with nulls |

The API groups and counts, so the rules about missing data live in one place and the web only draws.

The routes of M6b *(examples in the [M6b design](2026-12-21-m6b-design.md), section 4; every field in `openapi.json`)*:

| Route | Window | What it sends |
|---|---|---|
| `GET /body` | The last 13 complete weeks | `weight` and `bodyFat`, each with `latest` (last week with data), `average` (of the days with data) and `series` (11.2). Weight adds `limitKg` and `usualRange`; body fat adds `change` |
| `GET /training` | 6 months up to yesterday, and 13 complete weeks for the muscles up to `asOf` | `months` (`strength`, `cardio`, `other`, `total`), `muscles` (sets per week by group) and `hevy` (`connected`, `lastRunAt`, `failing`). `strength` is the count of `/home` |
| `GET /workouts` | The whole history, today included | `items`, newest first, with `source` (`hevy`, `hevy_and_watch` or `watch`), and `nextAfter`, the cursor of the next page |
| `GET /workouts/:id` | One session | Its exercises in order, each with `sets`, `best`, `volumeKg` and `hasDetail` (true only for exercises of weight and repetitions) |
| `GET /exercises/:templateId` | 90 days, today included; the records, the whole history | `records`, `lastDay` and `sessions`, oldest first. Not a series of 11.2: a day without a session is not a gap |

**In M7** *(examples in the [M7 design](2026-12-21-m7-design.md), section 8)* these windows are the ones without parameters, and `PeriodQuery` changes them, except the 14-day table, the 12 months of fitness, the list of workouts and the records. `/body`, `/activity`, `/training` and `/exercises` add `period`. The first three add the comparison: `status`, `before`, `now`, `change`, `beforeRange` and `nowRange` for each metric. `/body` adds the `stages` that touch the period, and its `series` are `null` when the period has no complete week. `muscles` is `null` only before the first Hevy workout or without a complete week: a window without training is 0.

**In M8** *(the [M8 design](2026-12-22-m8-design.md), section 7)* `/body` adds `composition` (fat mass and muscle mass, each with what body fat has) and `scaleLatest` (the 7 metrics of the scale, which do not depend on the period), and `/report` goes from 10 metrics to 13.

### 11.4 Errors

A global filter turns every exception into `{ "error": "CODE", "message": "English text for logs and developers" }`. Two errors carry a third field: `stage` (`STAGE_OVERLAP`) and `details` (the missing headers of the scale CSV). The web app maps each `error` code to its own Spanish text for the user.

| Code | HTTP | When |
|---|---|---|
| `UNAUTHENTICATED` | 401 | No session or an expired session |
| `INVALID_CREDENTIALS` | 401 | Wrong email or password (same message for both) |
| `INVALID_INGEST_TOKEN` | 401 | Ingestion token missing or wrong |
| `FORBIDDEN_ORIGIN` | 403 | `Origin` different from the web app's on a request that changes data |
| `RATE_LIMITED` | 429 | Too many login attempts |
| `INVALID_PERIOD` | 400 | Malformed period, `from > to`, dates after yesterday or too far apart, or parameters that do not go together |
| `INVALID_PAYLOAD` | 422 | Health Auto Export, history or CSV with an unexpected format, or a setting out of range |
| `PAYLOAD_TOO_LARGE` | 413 | Body over the route's limit |
| `STAGE_OVERLAP` | 409 | The stage overlaps another one. With a third field, `stage`: the id, name and dates of the other one. Checked under a lock, with the `EXCLUDE` constraint behind |
| `CONFIRMATION_REQUIRED` | 400 | `DELETE /data` with a body other than exactly `{ "confirm": "BORRAR TODO" }` *(M8)* |
| `NOT_FOUND` | 404 | Unknown or malformed id, a workout of another user, or an exercise that the user has never done or that is not of weight and repetitions *(M6b)*. In M7, also a stage |
| `SYNC_IN_PROGRESS` | 409 | `POST /sync/hevy` or `DELETE /data` *(M8)* while a sync holds the lock |
| `HEVY_NOT_CONFIGURED` | 409 | `POST /sync/hevy` without a saved key |
| `INVALID_HEVY_KEY` | 422 | Hevy rejects the key |
| `HEVY_UNAVAILABLE` | 502 | `POST /sync/hevy` when Hevy fails after the retries |
| `INTERNAL` | 500 | Anything else; the detail only goes to the log |

---

## 12. Web

| Piece | Choice | Reason |
|---|---|---|
| Base | React 19 + Vite + TypeScript, pnpm | M2 plan |
| Style | Tailwind 4 with `@codigo-obsidiana/design-tokens` and `@codigo-obsidiana/themes` (shadcn preset) | Design, section 8 |
| Routing | React Router 7 in library mode **(default)** | Familiar; five screens do not need more |
| Data | Native `fetch` with types from `openapi-typescript` *(changed in M6a; before: TanStack Query + `openapi-fetch`)* | One request per screen, or a few in Entrenos, does not need a library. If loading, error or caching logic starts to repeat, TanStack Query gets its own PR |
| Charts | shadcn `Chart`, on Recharts **(decided by Itzli 2026-12-21; before: visx)** | Same rule as every other component: shadcn with the Obsidiana preset. See 13.4 |
| Period | In the URL, in Spanish as `?sesion=` (`?periodo=30d&comparar=si`). The defaults, 90 days without comparison, are left out; an invalid value is read as the default; every internal link keeps it *(detailed in the M7 design, 5.4)* | Meets "the period is kept when switching screens" and can be shared or reloaded |
| PWA | `vite-plugin-pwa` with manifest and icons; the service worker does not cache data **(default)** | Install from Chrome or Safari without promising offline use |
| Format | `Intl.NumberFormat('es-MX')` and `Intl.DateTimeFormat('es-MX')` | No date libraries: days already arrive as `YYYY-MM-DD` |
| Theme | `prefers-color-scheme` with the `user_settings.theme` preference | Light and dark are both required. Today the web only follows the system; the API stores the preference, but no screen changes it yet |
| User-facing text | Spanish (Mexico), in one place in `tonalli-web` | The rest of the repos are in English |

**Screen states:** every chart has three states besides the normal one: loading (a skeleton of the same height), no data in the period, and API error with a retry button. Never a blank screen (PRD).

**Accessibility (findings from the Impeccable review):** every screen has an `h1` and every card its heading; chart text at least 12 px (11 px only in the tab bar); a meter above 100% still shows the goal mark *(changed 2026-12-21: shadcn `Progress` has no mark, the full bar is the goal)*. Added to the M6 design review.

---

## 13. Alternatives considered

### 13.1 Vercel proxy instead of a subdomain
**Approach:** Vercel forwards `/api/*` to Railway from the app's domain.
**Pros:** free in M3; no CORS; a single origin.
**Cons:** hides the network we want to learn; one more hop per call; Health Auto Export would still call Railway directly, so there would be two ways into the API.
**Why not:** moving Hobby one milestone earlier costs ~5 USD and leaves an architecture that is easier to explain.

### 13.2 JWT in a cookie instead of a session in Postgres
**Approach:** Passport + JWT in an httpOnly cookie, as in factorai-core.
**Pros:** same as at work; no database hit on every request.
**Cons:** an issued token cannot be revoked before it expires, except with a blocklist (which is another table); with a single user, the cost of reading the session is irrelevant.
**Why not:** a session in a table can be seen, deleted and explained; the difference from work is documented in the ADR.

### 13.3 Compute everything on the fly instead of the daily table
**Approach:** each report aggregates from the clean tables.
**Pros:** one less piece; derived data is never stale.
**Cons:** the morning weigh-in, workout merging and strength session are repeated in every query; harder to prove two reports give the same result.
**Why not:** the daily table puts each rule in a single place and can be compared day by day against the manual dashboard (PRD metric).

### 13.4 Recharts or hand-written D3 instead of visx
**Recharts:** quick for common charts, but the Horizon band, the hatched gaps and the custom annotations fight its closed components.
**Hand-written D3:** maximum control, but a lot of frontend code, which is not the project's focus.
**Why visx:** D3's pieces as React components; you control the SVG without writing everything.

**Changed 2026-12-21:** Itzli chose shadcn `Chart` (Recharts), to keep custom UI to a minimum and have one visual line. The objection above was answered in code: tonalli-web#16 proved the hatched gaps, the margin text and the left-to-right draw, and tonalli-web#17 removed visx (`docs/specs/2026-12-21-horizonte-2-design.md`, section 6).

### 13.5 Uploading the full XML or connecting directly to the database for the history
**Uploading the ZIP to the API:** 1 GB over HTTP to a service with 0.5 to 8 GB of RAM, and a file with clinical data we do not use in the cloud.
**Connecting the script to the production database:** requires exposing Postgres to the internet and bypasses the API's rules.
**Why the batch script:** the large file never leaves the Mac, and the data enters through the same door and the same rules as day-to-day data.

### 13.6 Railway cron service instead of `@nestjs/schedule`
**Pros:** separates the job from the API.
**Cons:** another service, another deployment and more configuration; with Hobby the API is always on anyway.
**Why not:** it can be moved later without changing the sync code (it is called the same way from the cron or from the route).

---

## 14. Security

- **Sensitive data:** all of it is health data. Only the metrics in section 7 get in; the Health Auto Export automations do not send medications, symptoms, mood, cycle, ECG or sexual activity, and the API ignores any metric outside the list.
- **Secrets:** `DATABASE_URL`, `SESSION_SECRET`, `HAE_TOKEN_SHA256`, `HEVY_API_KEY` only on Railway; `.env.example` without values; configuration is validated at startup (M2 plan, task 3) and the API does not start if one is missing.
- **Headers:** `helmet` with its defaults; HTTPS comes from Railway and Vercel.
- **Logs:** never the body of an ingestion or health values; only counts, ids and error codes.
- **Database:** Railway Postgres without public access; only the API reaches it over the private network. To connect from the Mac, `railway connect` temporarily.
- **Test data:** always made up; the examples in this document too.
- **Order:** nothing real reaches the cloud before M3 is closed (login, token and restored backup).

---

## 15. Operations

**Backups (M3 requirement):** Railway Hobby offers no volume backups (open question 1, answered: they are a Pro feature), so the encrypted `pg_dump` below is the backup, weekly. Minimum, no matter what: a monthly `pg_dump` to the Mac, encrypted with `age`, and **one real restore** into a local database before uploading real data. The procedure goes in `docs/runbooks/backups.md`.

**Deployment:** Railway deploys `tonalli-api` on merge to `main` and runs the migrations when the container starts (`typeorm migration:run` before `node dist/main`). Vercel deploys `tonalli-web` the same way. Rolling back: the previous deployment on Railway or Vercel with one click; new migrations only add things, so the previous code keeps working on the new schema **(default)**.

**Observability:** Nest `Logger` JSON logs on Railway; `GET /health` for Railway's health check; the in-app source status is version 1's "alert". No external service.

**Cost:** Railway Hobby 5 USD per month with a 10 USD spending limit; Vercel Hobby free; Health Auto Export with a lifetime license; Hevy Pro already paid. Within 200 MXN per month.

**Expected performance:**

| Operation | Volume | P95 target (server) |
|---|---|---|
| Reports (`/home`, `/body`, `/activity`, …) | A few per day | < 300 ms |
| Health Auto Export ingestion | 2 to 10 submissions per day | < 1 s |
| Rebuild of the whole daily table (3 years) | Per submission, and per sync with changes | < 200 ms (about 20 ms on the Mac with made-up data, tonalli-api#46) |
| Event-based Hevy sync | Hourly | < 10 s |

---

## 16. Testing

- **Unit (Jest):** each rule in section 10 with its edge cases: two weigh-ins in a day, a weigh-in at 12:01, a week with 2 weigh-ins, a 7-day window with 3 data points, an alert streak with an empty week in the middle, a Hevy workout without a Health copy, a Health copy without Hevy, 1RM with 11 reps, dates with U+202F, a night that crosses midnight.
- **Integration (Jest against Postgres in Docker):** repeated ingestion does not duplicate; `rebuildDays` gives the same numbers as the pure functions; the `EXCLUDE` constraint rejects overlapping stages; session, logout and CORS with `supertest`.
- **Contract:** CI generates `openapi.json` and fails if it differs from the one in the repo.
- **Comparison with the manual dashboard (M6):** a script loads data and compares the indicators with the dashboard of Dec 14, 2026, which had data up to Dec 13; difference ≤ 1% or explained in writing (PRD metric). **Met 2026-12-21:** 6 of 6 within 1% ([runbook](../runbooks/compare-dashboard.md)). Runs locally, never in CI, because it uses real data.
- **Web (Vitest + Testing Library, with a fake `fetch`):** loading, empty and error states; gaps in the charts; the period is kept when navigating.
- **E2E (Playwright, local, few):** login → Home with made-up data; change the period. Added in M7 **(default)**. Uploading a made-up Renpho CSV, added in M8.
- **Coverage:** `src/rules/` with 100% branch coverage; no numeric target for the rest.

---

## 17. Plan by milestone

| Milestone | What from this document gets built |
|---|---|
| M2 | `GET /health`, configuration, Docker, CI, contract, web app with tokens (plan already written) |
| M3 | Railway Hobby and `api.tonalli…`; `users`, `user_sessions`; login; guard; CORS and `Origin`; ingestion token; restored backup |
| M4 | `raw_payloads`, `workouts` and the Hevy tables, `source_status`; `HevyClient`, initial load, cron with cursor and advisory lock |
| M5 | Health Auto Export and history ingestion; Health tables; workout merging |
| M6a | `user_settings`; `daily_summary` and its rebuild; `/home`, `/activity` and their screens; comparison with the manual dashboard |
| M6b | `/body` (weight and body fat), `/training`, `/workouts`, `/exercises` and their screens: Cuerpo, Entrenos and Ejercicio, with sets per muscle group, the exercise detail (both moved from M7) and "Sincronizar ahora" |
| M7 | `PeriodQuery` with comparison; `stages`; `/report` and its screen |
| M8 | Renpho CSV; `/sources`; weight limit alert; full deletion |

No feature flags: there is a single user and each milestone ships complete. Rolling back means redeploying the previous version; if a rule comes out wrong, it is fixed and the history is computed again: with `raw:replay --all` if the rule cleans the raw data, or with `daily:rebuild --all` if it only builds the daily table.

---

## 18. Open questions

| # | Question | Owner | Date | Status |
|---|---|---|---|---|
| 1 | Which Postgres backups does Railway Hobby offer (automatic, retention, how to restore)? | Claude (research), Itzli (decide) | Start of M3 | **Answered 2026-12-19:** none; manual and scheduled volume backups are a Pro feature. Itzli chose the weekly encrypted `pg_dump` from the Mac ([runbook](../runbooks/backups.md)) |
| 2 | Exact shape of the Hevy API: pagination, events endpoint, muscle fields and set types | Itzli (key), Claude (test call) | Start of M4 | **Answered 2026-12-19:** matches Hevy's OpenAPI; empty fields are omitted, `is_custom` is absent, errors are plain text (M4 plan, Task 1). **2026-12-20:** `/v1/user/info` is the one endpoint that wraps its answer in `data`; found in production |
| 3 | Does Health Auto Export allow a custom `Authorization` header, and does it retry when the API answers with an error? | Itzli | **Before 2026-12-25** (end of the trial) | **Answered 2026-12-21:** the header works, in all three automations. A manual export that fails is not retried (M3). Automations run only with the iPhone unlocked. One automatic run is confirmed; how regularly iOS runs them over several days is not known. Not tested: whether an automatic run retries after an error |
| 4 | From which day the history (XML) hands over to Health Auto Export, so the same week does not mix origins | Itzli with Claude | Start of M5 | **Answered 2026-12-20:** the XML up to 2026-12-17, Health Auto Export from 2026-12-18. Since 2026-12-21 that date also decides which source wins a day (8.3) |
| 5 | Stage names in the UI and whether `kind` needs more values | Itzli | Start of M7 | **Answered 2026-12-21:** the user writes the name; the four kinds are enough (Déficit, Transición, Mantenimiento, Otra) |

---

## 19. Dependencies

| Dependency | Type | Status |
|---|---|---|
| Railway Hobby and the `api.tonalli.codigo-obsidiana.dev` domain (CNAME at GoDaddy) | Infrastructure | At the start of M3 |
| Vercel Hobby with `tonalli.codigo-obsidiana.dev` and the team's `GITHUB_TOKEN` | Infrastructure | M2 |
| Health Auto Export with REST automations | Third-party app | Trial until 2026-12-25, then a license |
| Hevy API (Hevy Pro) | Third-party service | Confirmed in M4 |
| `@nestjs/passport`, `passport-local`, `express-session`, `connect-pg-simple`, `argon2`, `@nestjs/throttler`, `helmet`, `@nestjs/schedule`, `sax`, `multer` | API libraries | Maintained |
| `openapi-typescript`, `react-router`, `recharts`, `vite-plugin-pwa` (not installed yet) | Web libraries | Maintained |
| `@codigo-obsidiana/design-tokens` 3 and `@codigo-obsidiana/themes` | Design | Published |

---

## 20. ADRs that come out of this

Decisions worth keeping separately, because someone will ask "why this way?" when this document is old:

1. Two repos with an OpenAPI contract instead of a monorepo.
2. API on a same-site subdomain, with Hobby from M3 (section 6).
3. Session in Postgres instead of JWT (section 7).
4. Raw → clean → derived daily table (section 8).
5. History imported with a local script in batches (section 9.2).

---

## Change history

| Version | Date | Author | Changes |
|---|---|---|---|
| v1.11 | 2027-01-01 | Itzli with Claude | Rule 1 prefers the first weigh-in from 04:00 on; one made after midnight counts only when the morning has no other |
| v1.10 | 2027-01-01 | Itzli with Claude | Weight, body fat and lean mass are also read from the scale CSV, and a day takes the first weigh-in of the morning across Health and the CSV (rule 9) |
| v1.9 | 2026-12-22 | Itzli with Claude | M8 is live: `weightAlert` described as it is, the four states of a source, what a repeated file and a row with an impossible date do, and the modules of settings, stages, sources and deletion. The version in the header now matches this table |
| v1.8 | 2026-12-22 | Itzli with Claude | M8 scale CSV upload: `POST /renpho/csv` (was `/ingest/renpho`), its response and errors; the reader is written in the API, without `csv-parse` |
| v1.7 | 2026-12-21 | Itzli with Claude | M7 design, approved by Itzli: comparison off by default and only with the previous period, with complete weeks; `GET /report`; `STAGE_OVERLAP` names the other stage; no `stage_id` in `daily_summary`; one color for the stages; the period in the address, in Spanish |
| v1.6 | 2026-12-21 | Itzli with Claude | The 1RM takes sets of 1 to 15 reps |
| v1.5 | 2026-12-21 | Itzli with Claude | M6b closed. `GET /training` replaces two planned routes; `/body`, `/workouts` and `/exercises` described; the usual range is the middle half of the weeks and leaves `/home`; a set counts once per muscle group; rules for best set, tonnage and records; the Hevy sync errors are in 11.4; sets per muscle and the exercise detail move from M7 to M6b |
| v1.4 | 2026-12-21 | Itzli with Claude | M6a closed. `daily_summary` without `stage_id` until M7; the rebuild covers the whole table; rules are plain functions in `src/rules/`; `GET /activity` described, with weekly bars and goal counts; web data stays on native `fetch`; Recharts proven and visx removed; M6 split into M6a and M6b |
| v1.3 | 2026-12-21 | Itzli with Claude | Charts move from visx to shadcn `Chart` (Recharts), pending the proof in code; meters without a goal mark. Design: `docs/specs/2026-12-21-horizonte-2-design.md` |
| v1.2 | 2026-12-19 | Itzli with Claude | Translated to English. API error `message` fields are in English; the web app maps each code to Spanish user-facing text |
| v1.1 | 2026-12-18 | Itzli with Claude | Text generalized so the repo can be public: stages use generic kinds (deficit, transition, maintenance, other), the weight limit alert has generic text, the limit is set by the user, and there are no medication names or personal data |
| v1.0 | 2026-12-18 | Itzli with Claude | Approved without changes. ADRs 0001 to 0005 written from section 20 |
| v0.1 | 2026-12-18 | Itzli with Claude | First draft: subdomain with Hobby in M3, session in Postgres, visx, daily table |
