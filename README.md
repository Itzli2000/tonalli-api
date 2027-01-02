# tonalli-api

API for **Tonalli**, a personal health app that brings Apple Health, Hevy and Renpho data together in one place and lets you explore it by period, stage and exercise.

*Tonalli* is a Nahuatl word tied to vital force and health. See its entry in the [Gran Diccionario Náhuatl (UNAM)](https://gdn.iib.unam.mx/).

The project is also a learning exercise: building and understanding a backend end to end.

## Pieces

- **`tonalli-api`** (this repo): NestJS, TypeORM and Postgres, in Docker. Deployed on Railway.
- **`tonalli-web`**: the React + Vite app, on Vercel. Its types are generated from this API's OpenAPI contract.

## Documentation

All project documentation lives here:

| Document | Path |
|---|---|
| Design | [`docs/specs/2026-12-18-tonalli-design.md`](docs/specs/2026-12-18-tonalli-design.md) |
| PRD v1 | [`docs/specs/2026-12-18-tonalli-prd-v1.md`](docs/specs/2026-12-18-tonalli-prd-v1.md) |
| Tech spec | [`docs/specs/2026-12-18-tonalli-tech-spec.md`](docs/specs/2026-12-18-tonalli-tech-spec.md) |
| Visual research | [`docs/specs/2026-12-18-tonalli-visual-research.md`](docs/specs/2026-12-18-tonalli-visual-research.md) |
| Architecture decisions | [`docs/adr/`](docs/adr/) |
| Roadmap | [`docs/roadmap.md`](docs/roadmap.md) |
| Milestone plans | [`docs/plans/`](docs/plans/) |
| Learning notes | [`docs/learnings/`](docs/learnings/) |
| Retrospective of version 1 (draft) | [`docs/retrospective-v1.md`](docs/retrospective-v1.md) |

## Running locally

Requirements: Node 24 (`nvm use` reads `.nvmrc`), pnpm and Docker.

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Create `.env` from `.env.example` with these local values (they are not secret: the database lives on your machine and holds no real data):

   ```
   NODE_ENV=development
   PORT=3000
   DATABASE_URL=postgres://tonalli:tonalli@localhost:5433/tonalli
   FRONTEND_ORIGIN=http://localhost:5173
   SESSION_SECRET=local-development-session-secret-not-real-0123
   # SHA-256 of the made-up local token 'local-ingest-token-not-real'
   HAE_TOKEN_SHA256=99fa9fc85f04b0c77ba752dea7b9046063d05dbfbfa30448f154317389314385
   # base64 of the made-up 32 characters 'local-encryption-key-not-real-01'
   ENCRYPTION_KEY=bG9jYWwtZW5jcnlwdGlvbi1rZXktbm90LXJlYWwtMDE=
   ```

3. Start Postgres (port 5433 on your machine, so it does not clash with another local Postgres):

   ```bash
   docker compose up -d --wait db
   ```

4. Run the migrations and start the API (it reloads on save):

   ```bash
   pnpm migration:run
   pnpm start:dev
   ```

   `curl localhost:3000/health` returns `{"status":"ok","db":"up"}`, or `503 {"status":"error","db":"down"}` when the database does not answer.

5. Tests, lint and types (the e2e tests need the Postgres from step 3):

   ```bash
   pnpm test
   pnpm lint
   pnpm typecheck
   ```

6. When you are done, stop Postgres. This keeps its data; `docker compose down -v` also deletes it:

   ```bash
   docker compose down
   ```

## Creating the user

Tonalli has one user and no sign-up. Create it from the terminal; the password is typed twice, hidden, and must have at least 12 characters:

```bash
pnpm user:create --email you@example.com
```

In production, open a shell in the `tonalli-api` service and run the compiled version. The first time, install the Railway CLI and link this folder to the service (project `tonalli`, environment `production`, service `tonalli-api`; the link is stored in the CLI's own config, not in the repo):

```bash
brew install railway
railway login
railway link
```

Then:

```bash
railway ssh
npm run user:create:prod -- --email you@example.com
```

Passwords are stored as argon2id hashes; the password itself never reaches the database.

## Health Auto Export

The iPhone app Health Auto Export posts to `POST /ingest/health-auto-export` with `Authorization: Bearer <token>`. The API only stores the token's SHA-256, never the token:

```bash
TOKEN=$(openssl rand -hex 32)                      # goes into Health Auto Export only
printf %s "$TOKEN" | shasum -a 256 | cut -d' ' -f1 # goes into HAE_TOKEN_SHA256 on Railway
```

The endpoint checks the token, stores the body as it came in `raw_payloads`, fills the clean tables from it and rebuilds the daily table. Bodies up to 5 MB are accepted there; every other route keeps a 100 KB limit.

The history from before Health Auto Export is imported once with a local script, `pnpm history:import <export.xml> --from <date> --until <date>`. `--weigh-ins-from` lets weigh-ins start before `--from`, and `--dry-run` sends nothing. Steps: [`docs/runbooks/health-history-import.md`](docs/runbooks/health-history-import.md).

## Hevy

Each user connects Hevy with their own API key (Hevy → Settings → Developer, needs Hevy Pro), pasted in the web app's Ajustes. The API checks it against Hevy's `/v1/user/info`, stores it encrypted with `ENCRYPTION_KEY` (AES-256-GCM, [ADR-0006](docs/adr/0006-hevy-credential-encrypted-per-user.md)) in `hevy_connections`, and only ever shows its last 4 characters.

The sync runs inside the API:

- **First run (backfill):** the exercise catalog, then every workout page. Hevy pages hold 10 workouts and 100 templates.
- **Then, every hour at minute 23** (`@Cron('23 * * * *')`): Hevy's workout events since the cursor. Edits replace a workout's exercises and sets, and deletions fill `deleted_at`. The `effective_workouts` view hides deleted workouts.
- **By hand:** `POST /sync/hevy` with a session, which is what "Sincronizar ahora" in Entrenos calls. It answers `409 SYNC_IN_PROGRESS` while another run holds the lock.

Every Hevy page is stored raw in `raw_payloads` before the clean tables are written. `source_status` keeps the cursor and the last error (`INVALID_HEVY_KEY`, `RATE_LIMITED` or `HEVY_UNAVAILABLE`). The logs show counts only, never workout content or the key:

```text
[HevySyncCron] Hevy sync events: 1 upserted, 0 deleted, 1 pages
```

## The scale CSV

The scale's app sends weight, body fat and lean mass to Apple Health, often later, and never the rest. The user exports a CSV from it and uploads it in the web app's Ajustes: `POST /renpho/csv`, `multipart/form-data`, one file of up to 2 MB in the field `file`, with a session.

- Columns are found by their Spanish header, never by position. 7 are required: visceral fat, body water, muscle mass, bone mass, protein, basal metabolism and metabolic age. Weight, body fat and lean mass are read when the file has them, and each day takes its morning weigh-in across Health and the file.
- The file is stored raw first, in `raw_payloads`. Every weigh-in is kept; charts and the report use the morning one: the first from 04:00 to noon, or else the first after midnight.
- The answer counts what happened: `{ rowsRead, rowsSkipped, stored, duplicate, from, to, duplicateFile }`. The same file again stores nothing, and a newer file that overlaps adds only what is new.
- A file over 2 MB answers `413 PAYLOAD_TOO_LARGE`. One that is not the scale's CSV answers `422 INVALID_PAYLOAD`, with the missing headers in `details`.

The logs show counts only, never a value or a line of the file.

## Sources, stored data, weight alert and deletion

- **`GET /sources`** gives the state of Health, Hevy and the scale: `ok`, `behind`, `error` or `never`. It is worked out when it is asked for. Behind means 36 hours without Health data, 24 hours without a Hevy sync, or 45 days without a scale upload.
- **`GET /data`** says what is stored of each source: how much, the first day and the last one. Health counts days, Hevy counts workouts and the scale counts weigh-ins. Without data the count is 0 and the days are `null`. The profile menu of the web shows it.
- **`weightAlert` in `GET /home`** is there when the weekly average has been above the weight limit for enough weeks in a row, and `null` otherwise. `PUT /settings` sets the limit and the weeks (`alertWeeks`, 2 to 8, 3 by default). A week without weigh-ins neither counts nor ends the streak.
- **`DELETE /data`** deletes all the health data of the user, in one transaction. It needs the body `{ "confirm": "BORRAR TODO" }` and answers 204. The account, the settings, the stages and the Hevy connection stay. While a Hevy sync is running it answers `409 SYNC_IN_PROGRESS` and deletes nothing. What was imported once by hand does not come back on its own (tech spec 8.7).

## Cleaning the raw data again

When a rule that cleans the data was wrong, `pnpm raw:replay --all` reads every row of `raw_payloads` again with the fixed rule and rebuilds the daily table. `--dry-run` saves nothing. When to use it, and how to run it in production: [`docs/runbooks/raw-replay.md`](docs/runbooks/raw-replay.md).

## Reading by period

`GET /body`, `/activity`, `/training` and `/exercises/:templateId` take the same query. Without parameters they answer 90 days without comparison.

Every response over 1 KB goes out compressed, with Brotli or gzip, when the client accepts it (the `compression` package), so a long period such as `all` stays small on the wire.

| Parameter | Values | Notes |
|---|---|---|
| `period` | `7d`, `30d`, `90d`, `ytd`, `all`, `custom` | `90d` by default. Days are counted in Mexico City. `7d` and `30d` end today, and the rest end yesterday |
| `from`, `to` | `YYYY-MM-DD` | Required with `custom` and refused without it. `to` is yesterday at the latest, and the range is at most 1,830 days |
| `compare` | `previous`, `none` | Only `/body`, `/activity` and `/training`. Compares with the period before, or the first week with the last one in `ytd` and `all` |

`7d`, `30d` and `custom` of up to 31 days go **by days**: the figures come from exactly those days, against as many days just before, and the answer says `unit: "day"`. The rest go by complete weeks, Monday to Sunday. An average divides by the days with data, and the steps and energy of today are shown but not averaged. The whole rule is in section 13 of [the M7 design](docs/specs/2026-12-21-m7-design.md).

Anything malformed or out of those limits answers `400 INVALID_PERIOD`.

`GET /body` also has `composition`, with fat mass and muscle mass by week or by day, and `scaleLatest`, the latest value of the 7 metrics of the scale with its change since about 30 days before. `scaleLatest` does not change with the period.

`GET /report` compares 13 indicators of the three screens. It takes `period` (with `from` and `to`), or two stages: `stage` is "Ahora", and `against` is "Antes", another stage or `first_week` for the stage's own first week. It always compares, so it refuses `compare`. Between two stages, each metric of Cuerpo that can be compared also has `startEnd`: its first and its last week with data in each stage, or `null` for a stage with only one. In any other case `startEnd` is `null`.

`/stages` keeps the stages of the process (a name, a kind, a start and an optional end):

- `GET /stages` lists them.
- `POST /stages` adds one. With `closeStageId`, it also ends that open stage the day before the new one starts, in the same transaction.
- `PATCH /stages/:id` changes only the fields sent, and `DELETE /stages/:id` answers 204.
- Two stages never overlap: the database refuses it with an exclusion constraint, and the API answers `409 STAGE_OVERLAP` with the earliest stage in the way.

## API contract

The API describes itself with OpenAPI:

- **Swagger UI** at `/docs` (for example `http://localhost:3000/docs`) to read and try the endpoints.
- **`openapi.json`** at the repo root, committed. `tonalli-web` copies it to generate its types.

After changing an endpoint or a DTO, regenerate the file and commit it with the change (it needs no database):

```bash
pnpm openapi:export
```

CI fails if `openapi.json` does not match the code.

## Running the production image locally

The `Dockerfile` builds the same image Railway runs. To start the API and Postgres together in containers:

```bash
docker compose up --build -d --wait
curl localhost:3000/health
```

Inside Compose's network the API reaches the database as `db:5432`, so it does not need your `.env`. Stop everything with `docker compose down` (add `-v` to also delete the database).

The image is built in stages: one installs everything and compiles TypeScript, another installs production dependencies only, and the final one copies just `dist/` and those dependencies and runs as the non-root `node` user.

## Deployment (Railway)

Railway builds the root `Dockerfile` on every merge to `main` (it detects the file on its own). The service is configured by hand in Railway's dashboard, under the service's **Settings**:

| Setting | Value | Why |
|---|---|---|
| Pre-deploy command | `npm run migration:run:prod` | Applies pending migrations from the compiled `dist/` before each deploy. If a migration fails, the new version is not deployed |
| Healthcheck path | `/health` | Railway waits for a 200 before sending traffic to the new version |
| Variables | `DATABASE_URL` (reference to Railway's Postgres), `FRONTEND_ORIGIN` (`https://tonalli.codigo-obsidiana.dev`), `SESSION_SECRET` (`openssl rand -base64 48`, typed in the dashboard), `HAE_TOKEN_SHA256` (see "Health Auto Export" above), `ENCRYPTION_KEY` (`openssl rand -base64 32`, also saved in 1Password: losing it makes the secrets stored in the database unreadable, see [ADR-0006](docs/adr/0006-hevy-credential-encrypted-per-user.md)) | Never in the repo. Railway sets `PORT` itself (to `8080`) |
| Networking | Custom domain `api.tonalli.codigo-obsidiana.dev`, target port `8080` | See "Custom domain" below. Railway's generated domain still works, also on `8080` |

CORS only accepts requests from `FRONTEND_ORIGIN`.

Variables added in the dashboard stay **staged** until someone deploys the pending changes. Check before merging code that needs a new variable.

### Custom domain

The API is served at `https://api.tonalli.codigo-obsidiana.dev`, on the same site as the web app, so the session cookie is first-party and iPhone browsers send it ([ADR-0002](docs/adr/0002-api-on-same-site-subdomain.md)). With the API on Railway's own `*.up.railway.app` domain, login would not work on the iPhone.

How it was set up:

1. In Railway, **Settings → Networking → Custom Domain** on `tonalli-api`, with target port `8080`. The port matters: Railway sends traffic to the port the domain names, and the API listens on the `PORT` Railway injects (`8080`). A domain on another port answers `502`.
2. Railway shows two DNS records to create at the domain's DNS provider (GoDaddy for `codigo-obsidiana.dev`):
   - a `CNAME` for `api.tonalli` pointing to a host under `up.railway.app` (routes the traffic);
   - a `TXT` for `_railway-verify.api.tonalli` (proves the domain is ours).

   GoDaddy appends the domain itself, so the name is `api.tonalli`, not the full hostname.
3. Once Railway sees both records it issues a Let's Encrypt certificate. It took about two minutes. Until then the browser shows a certificate error for that hostname.
4. In Vercel, `VITE_API_URL=https://api.tonalli.codigo-obsidiana.dev` for Production and Preview, then a **redeploy**. Vite writes the variable into the JavaScript at build time, so changing it without rebuilding changes nothing.

To check it:

```bash
dig +short CNAME api.tonalli.codigo-obsidiana.dev
curl https://api.tonalli.codigo-obsidiana.dev/health   # {"status":"ok","db":"up"}
```

### Railway plan

The service runs on Railway's 30-day trial, which already allows one custom domain per service. The trial ends after 30 days or when its 5 USD credit runs out, whichever comes first, and the services stop. Before that, the workspace moves to **Hobby** (5 USD per month) with a 10 USD spending limit. M4 needs Hobby anyway: the Hevy sync needs a service that does not sleep.

Railway's file-based config (`railway.json`) is deprecated and new services do not read it. Its replacement, infrastructure as code in `.railway/railway.ts`, is a candidate for M3.

## Backups

Railway's volume backups are a Pro feature, so Tonalli's backup is a weekly `pg_dump` made from the Mac and encrypted with age (`scripts/backup-db.sh`). Setup, the backup itself, the restore drill and how to restore production are in [`docs/runbooks/backups.md`](docs/runbooks/backups.md).

## Versions

The repository uses [semantic versioning](https://semver.org), on its own numbers: `tonalli-api` and `tonalli-web` do not have to match.

| Change | Number |
|---|---|
| A fix that adds nothing new | patch: 1.0.**1** |
| Something new that does not break what exists | minor: 1.**1**.0 |
| A change to the API that breaks the web app or an automation that sends data | major: **2**.0.0 |

The pull request that reaches `main` raises the version in `package.json`; `openapi.json` takes it from there. As the last step of the branch, with everything committed:

```bash
release-cli release --type minor     # preview
release-cli release --type minor -x  # version, changelog, commit, push and pull request
```

After the merge, [`release.yml`](.github/workflows/release.yml) creates the tag and the GitHub release (`v1.0.0`) on that commit, with the notes from `CHANGELOG.md`. Changes to documentation alone do not need a version.

## Language

Everything in this repository is in English. Only the app's user-facing text is in Spanish (Mexico), and it lives in `tonalli-web`.

## License

MIT. See [`LICENSE`](LICENSE).
