# M1 and M2: data validation and end-to-end skeleton. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Confirm with real data how Apple Health and Hevy data arrives, and have a minimal deployed app (Nest API + Postgres on Railway, React web on Vercel) that shows whether the API and the database are alive.

**Architecture:** Two repositories. `tonalli-api`: NestJS 11 on Express, TypeORM and Postgres, with the project docs; Postgres in Docker Compose for development; deployed as a container on Railway next to its Postgres. `tonalli-web`: React + Vite with the Código Obsidiana tokens, on Vercel Hobby. The API publishes its OpenAPI contract (`openapi.json`) and the web app generates its types from it. The web app calls the API's `GET /health`.

**Change 2026-12-18:** the original plan was a monorepo (`apps/api`, `apps/web`, `packages/shared`). It changed to two repos before Task 1 started; see section 8 of the design.

**Changes during execution (2026-12-18 and 2026-12-19):** both repos are public; pnpm 11 instead of 10 (the version installed); local Postgres on host port 5433 instead of 5432, so it does not clash with other local databases; everything in the repositories is written in English (only the app's user-facing text stays in Spanish).

**Tech Stack:** Node 24 LTS, pnpm 11, TypeScript, NestJS 11, @nestjs/config, @nestjs/swagger, TypeORM 0.3, pg, class-validator, Jest + supertest, Postgres 17, Docker, React 19 + Vite + Vitest + Testing Library, Tailwind 4, @codigo-obsidiana/design-tokens 3 and @codigo-obsidiana/themes, openapi-typescript, GitHub Actions, Railway, Vercel.

**Spec:** `docs/specs/2026-12-18-tonalli-design.md` (and `docs/roadmap.md`).

## Global Constraints

- Each task is a small PR: one concept, under ~200 hand-written lines. The PR description explains what, why, the discarded alternative and the new concepts with links to the official documentation, and includes 2 or 3 comprehension questions about its own code. Itzli answers, approves and merges; Claude never merges.
- Commits and PRs without `Co-Authored-By` or any attribution line (Itzli's preference). Messages in Conventional Commits format.
- Everything in the repositories is in English: docs, README, code, comments, API messages, commits and PRs. Only the app's user-facing text is in Spanish (Mexico).
- No secrets or real health data in the repo. `.env` ignored; `.env.example` without values.
- Budget: M1 and M2 on Railway's free plan (30-day trial, then the Free plan). Move to Hobby (5 USD) at the start of M3 (ADR-0002). Once on it, a spending limit of no more than 200 MXN per month (about 10 USD). Vercel on Hobby.
- Creating accounts and remote repos and configuring external services is done by Itzli (or by Claude with his explicit OK at that moment).
- Project name: `tonalli`. Repos `tonalli-api` and `tonalli-web` (public, account `Itzli2000`), cloned in `~/Documents/Github/`. Frontend on `tonalli.codigo-obsidiana.dev`.
- When a change touches both repos, the API PR goes first and then the web PR.

## Review Focus

1. **An environment variable is missing on Railway:** the API must not start halfway; it must fail at startup with a message that names the variable. Tested in Task 3.
2. **The database does not answer:** `GET /health` responds 503 with `db: "down"`, and the process does not crash. Tested in Task 3.
3. **Request from another site:** CORS only accepts the configured frontend origin. Tested in Task 9.
4. **The API is down or slow:** the web app shows "API no disponible" ("API unavailable"), never a blank screen. Tested in Task 8.
5. **A `.env` slips into the repo:** CI fails if any `.env` file (other than `.env.example`) is committed, in both repos. Steps in Tasks 5 and 7.
6. **The frontend and the API stop matching:** the web app's types come from the API's `openapi.json`; if the API changes a response, the web app's typecheck fails when the contract is updated. Tested in Task 8.

---

### Task 0 (M1): Validation with real data

No app code; the result is text in the design. Itzli does the steps with his phone and his key; Claude analyzes the output without the key going through the chat.

- [x] **Step 1: Export a Health Auto Export sample.** In the app, a manual JSON export of the last 7 days, with: steps, active calories, basal calories, exercise minutes, sleep, resting HR, HRV, VO2max, weight, body fat % and workouts. Daily aggregation for metrics, and a second export without aggregation (individual records). Save it in `~/Desktop/muestras-salud/` (outside any repo).
- [x] **Step 2: Request a Hevy sample.** With the key in a terminal environment variable (not written in the chat): `curl -H "api-key: $HEVY_API_KEY" "https://api.hevyapp.com/v1/workouts?page=1&pageSize=5" > ~/Desktop/muestras-salud/hevy-workouts.json`, and the same for `/v1/workout_events?page=1&pageSize=5&since=2026-12-01T00:00:00Z` and `/v1/exercise_templates?page=1&pageSize=5`. (Moved to the start of M4; the web CSV export was used for M1.)
- [x] **Step 3: Answer the questions in section 7 of the design** by comparing the aggregated sample against the number the Health app shows for the same days:
  - Do the aggregated daily steps match the Health app (already deduplicated) or the sum of watch + iPhone?
  - Does each record carry its source (Apple Watch, iPhone, Renpho)?
  - Do Hevy workouts also appear in Health?
  - How does sleep arrive (by stage, by night, which day is it assigned to)?
  - Which time zone do the dates come in?
  - Does Hevy include the muscle group in the exercise catalog? How many pages does the history have?
- [x] **Step 4: Update section 7 of the design** with the answers, confirming or changing rules 2 and 7. That version of the design is the one that goes into `tonalli-api` in Task 1.

---

### Task 1: `tonalli-api` repo and base

**Files (in `tonalli-api`):**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `.nvmrc`, `.env.example`, `README.md`, `LICENSE` (MIT), `docs/` (design, roadmap and this plan), `docs/learnings/.gitkeep`

**Interfaces:**
- Produces: `pnpm test`, `pnpm lint`, `pnpm typecheck` scripts (filled in Task 2); `.nvmrc` with `24`; `packageManager` field with pnpm.

- [x] **Step 1:** Itzli creates the `tonalli-api` repo on GitHub (or Claude with `gh`, with his OK) and it is cloned to `~/Documents/Github/tonalli-api`.
- [x] **Step 2:** Create the files above. `.gitignore` includes `node_modules`, `dist`, `.env`, `.env.*` with the `!.env.example` exception, `coverage`. README: what Tonalli is, that the frontend lives in `tonalli-web`, how to run it locally (completed in later tasks), link to the design.
- [x] **Step 3: Verify.** Run: `pnpm install && git status`. Expected: installs without errors; `git status` does not list `.env`.
- [x] **Step 4: Commit and PR** `chore: initial project setup`.

### Task 2: Minimal Nest API with `GET /health`

**Files (in `tonalli-api`):**
- Create: Nest project at the root: `src/main.ts`, `src/app.module.ts`, `src/health/health.controller.ts`, `src/health/health.module.ts`, `test/health.e2e-spec.ts`, `jest.config.ts`, `nest-cli.json`

**Interfaces:**
- Produces: `GET /health` → 200 `{ "status": "ok" }`. `main.ts` listens on `process.env.PORT ?? 3000`. `HealthModule`, which Task 3 extends.

- [x] **Step 1: Failing test** in `test/health.e2e-spec.ts`:

```ts
it('GET /health responds ok', async () => {
  const res = await request(app.getHttpServer()).get('/health');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ status: 'ok' });
});
```

- [x] **Step 2:** Run: `pnpm test:e2e`. Expected: FAIL (404).
- [x] **Step 3:** Implement `HealthController.check(): { status: 'ok' }` with `@Get()` in `@Controller('health')`.
- [x] **Step 4:** Run: `pnpm test:e2e`. Expected: PASS.
- [x] **Step 5: Commit and PR** `feat: add health endpoint`.

### Task 3: Validated configuration and Postgres with TypeORM

**Files (in `tonalli-api`):**
- Create: `docker-compose.yml` (service `db`: `postgres:17`, host port 5433, volume `pgdata`), `src/config/env.validation.ts`, `src/database/data-source.ts`, `src/database/database.module.ts`
- Modify: `src/app.module.ts`, `src/health/health.controller.ts`, `.env.example`, `README.md`
- Test: `src/config/env.validation.spec.ts`, `test/health.e2e-spec.ts`

**Interfaces:**
- Consumes: `HealthModule` from Task 2.
- Produces: `validateEnv(config: Record<string, unknown>): Env` with `Env = { DATABASE_URL: string; PORT: number; FRONTEND_ORIGIN: string }` (PORT defaults to 3000). `AppDataSource` exported from `data-source.ts` for the migrations CLI. `migration:generate` and `migration:run` scripts. `GET /health` → 200 `{ status: 'ok', db: 'up' }` or 503 `{ status: 'error', db: 'down' }`.

- [x] **Step 1: Failing tests** in `env.validation.spec.ts`:

```ts
it('throws naming DATABASE_URL when it is missing', () => {
  expect(() => validateEnv({ FRONTEND_ORIGIN: 'http://localhost:5173' }))
    .toThrow(/DATABASE_URL/);
});
it('defaults PORT to 3000', () => {
  expect(validateEnv({ DATABASE_URL: 'postgres://u:p@localhost:5432/db', FRONTEND_ORIGIN: 'http://localhost:5173' }).PORT).toBe(3000);
});
```

and in `health.e2e-spec.ts`, the existing test changes to `expect(res.body).toEqual({ status: 'ok', db: 'up' })`, plus:

```ts
it('GET /health responds 503 when the database is down', async () => {
  jest.spyOn(dataSource, 'query').mockRejectedValueOnce(new Error('connection refused'));
  const res = await request(app.getHttpServer()).get('/health');
  expect(res.status).toBe(503);
  expect(res.body).toEqual({ status: 'error', db: 'down' });
});
```

- [x] **Step 2:** Run: `docker compose up -d db && pnpm test && pnpm test:e2e`. Expected: FAIL.
- [x] **Step 3:** Implement `validateEnv` with class-validator (`plainToInstance` + `validateSync`) and wire it into `ConfigModule.forRoot({ validate: validateEnv })`. `TypeOrmModule.forRootAsync` with `url: DATABASE_URL`, `synchronize: false`, `migrations` in `src/database/migrations`. The health check runs `dataSource.query('SELECT 1')`; if it fails it responds 503 with an `HttpException`.
- [x] **Step 4:** Run the same tests. Expected: PASS. Also, `pnpm migration:run` finishes without errors.
- [x] **Step 5: Commit and PR** `feat: validate env and connect to postgres`.

### Task 4: API Docker image

**Files (in `tonalli-api`):**
- Create: `Dockerfile` (multi-stage: `node:24-alpine` build with pnpm, a final image with only `dist` and production dependencies, non-root user, `CMD ["node", "dist/main.js"]`), `.dockerignore`
- Modify: `docker-compose.yml` (an `api` service built from the Dockerfile, depends on `db`), `README.md`

**Interfaces:**
- Produces: an image that starts with `DATABASE_URL`, `PORT`, `FRONTEND_ORIGIN`; Railway builds it from the root `Dockerfile`.

- [ ] **Step 1:** Run: `docker compose up --build -d && curl -s localhost:3000/health`. Expected: `{"status":"ok","db":"up"}`.
- [ ] **Step 2:** Run: `docker compose stop db && curl -s -o /dev/null -w '%{http_code}' localhost:3000/health`. Expected: `503`, and `docker compose ps` shows `api` still running.
- [ ] **Step 3:** Run: `docker image ls` and note the image size in the PR description (a figure for the post).
- [ ] **Step 4: Commit and PR** `build: add production dockerfile`.

### Task 5: `tonalli-api` CI on GitHub Actions

**Files (in `tonalli-api`):**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Produces: a job on every push and PR with Node 24 and pnpm: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, e2e against a `postgres:17` service of the workflow itself, and the secrets check.

- [ ] **Step 1:** Write the workflow. Secrets step:

```bash
if git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$'; then echo "Committed .env file"; exit 1; fi
```

- [ ] **Step 2:** Verify on a test branch that a committed `.env` makes the job fail (and delete the branch).
- [ ] **Step 3:** Open the PR and confirm the check is green. Itzli turns on `main` protection on GitHub, requiring this check.
- [ ] **Step 4: Commit and PR** `ci: add checks workflow`.

### Task 6: API OpenAPI contract

**Files (in `tonalli-api`):**
- Create: `src/openapi.ts` (builds the document with `SwaggerModule.createDocument`), `scripts/export-openapi.ts`, `openapi.json` (committed)
- Modify: `src/main.ts` (Swagger UI at `/docs`), `src/health/health.controller.ts` (response DTO with `@ApiProperty` and `@ApiResponse` for 200 and 503), `package.json` (`openapi:export` script), `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `GET /health` from Task 3.
- Produces: `openapi.json` at the root with the `/health` schema (200 `{ status, db }` and 503). `pnpm openapi:export` script. CI fails if `openapi.json` does not match the code (it is exported and compared with `git diff --exit-code openapi.json`).

- [ ] **Step 1: Failing test** in `test/openapi.e2e-spec.ts`: the generated document has `paths['/health'].get.responses` with `200` and `503`.
- [ ] **Step 2:** Run: `pnpm test:e2e`. Expected: FAIL.
- [ ] **Step 3:** Implement the DTO, the decorators and the export script (same pattern as factorai-core's `openapi:export`).
- [ ] **Step 4:** Run: `pnpm test:e2e && pnpm openapi:export && git diff --exit-code openapi.json`. Expected: PASS and no diff after committing the file. Open `localhost:3000/docs` and see the endpoint.
- [ ] **Step 5: Commit and PR** `feat: publish openapi contract`.

### Task 7: `tonalli-web` repo with the Código Obsidiana visual style

**Files (in `tonalli-web`):**
- Create: Vite React TS project at the root, `.npmrc` (`@codigo-obsidiana:registry=https://npm.pkg.github.com` and `//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}`, same as codigo-obsidiana), `src/styles/global.css` (Tailwind 4 + `@import "@codigo-obsidiana/design-tokens/obsidiana/css"` + the `@codigo-obsidiana/themes` preset), `.gitignore`, `.nvmrc`, `.env.example` (`VITE_API_URL=`), `README.md`, `LICENSE` (MIT), `.github/workflows/ci.yml`

**Interfaces:**
- Produces: a base page with the `obsidiana` brand's typography and colors; `pnpm test` (Vitest + Testing Library), `pnpm lint`, `pnpm typecheck` scripts; CI with the same steps as the API (including the `.env` check), with the workflow's `GITHUB_TOKEN` (`packages: read` permission) to install the packages.

- [ ] **Step 1:** Itzli creates the `tonalli-web` repo (or Claude with `gh`, with his OK) and it is cloned to `~/Documents/Github/tonalli-web`.
- [ ] **Step 2:** Create the project and the files above. Choose the `themes` preset (shadcn by default) and note it in the PR description. README with a link to the `tonalli-api` docs.
- [ ] **Step 3: Verify.** Run: `pnpm install && pnpm build && pnpm test`. Expected: installs the GitHub Packages packages, builds and passes. `pnpm dev` shows the page with Código Obsidiana's colors and fonts.
- [ ] **Step 4:** Open the PR and confirm CI is green. Itzli protects `main`, requiring the check.
- [ ] **Step 5: Commit and PR** `chore: initial web setup with codigo obsidiana tokens`.

### Task 8: Web app that shows the API status

**Files (in `tonalli-web`):**
- Create: `contract/openapi.json` (copy of `tonalli-api`'s), `scripts/gen-contract.mjs`, `src/api/contract.d.ts` (generated with `openapi-typescript`), `src/api/health.ts`, `src/components/HealthStatus.tsx`, `src/components/HealthStatus.test.tsx`
- Modify: `package.json` (`gen:contract` and `verify:contract` scripts), `vite.config.ts` (proxy `/health` → `localhost:3000` in development), `.github/workflows/ci.yml` (runs `verify:contract`)

**Interfaces:**
- Consumes: `openapi.json` from Task 6.
- Produces: `fetchHealth(baseUrl: string, timeoutMs = 5000): Promise<HealthResponse>`, with `HealthResponse` taken from the generated contract, which rejects if the response is not 2xx or times out. `VITE_API_URL` variable. `<HealthStatus />` shows (user-facing Spanish text) "API: en línea · Base de datos: en línea" (both online), "Base de datos: caída" (database down, 503) or "API no disponible" (API unavailable: error or timeout).

- [ ] **Step 1: Failing tests** in `HealthStatus.test.tsx` (with a mocked `fetch`):

```tsx
it('shows API and database online', async () => { /* fetch → 200 {status:'ok', db:'up'} */
  expect(await screen.findByText('API: en línea · Base de datos: en línea')).toBeInTheDocument();
});
it('shows database down on 503', async () => { /* fetch → 503 {status:'error', db:'down'} */
  expect(await screen.findByText('Base de datos: caída')).toBeInTheDocument();
});
it('shows API unavailable when fetch fails', async () => { /* fetch rejects */
  expect(await screen.findByText('API no disponible')).toBeInTheDocument();
});
```

- [ ] **Step 2:** Run: `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Copy `openapi.json` from `tonalli-api`, run `pnpm gen:contract` and implement `fetchHealth` (with `AbortController` for the timeout) and `HealthStatus` with the theme's components. Minimal design, legible on the iPhone.
- [ ] **Step 4:** Run: `pnpm test && pnpm typecheck`. Expected: PASS. With `docker compose up` in `tonalli-api` and `pnpm dev` here, the page shows both online (through Vite's proxy).
- [ ] **Step 5: Test the contract.** On a local branch, change `db` to `database` in the `openapi.json` copy and regenerate. Expected: `pnpm typecheck` fails in `HealthStatus`. Revert. Note the result in the PR.
- [ ] **Step 6: Commit and PR** `feat: show api health`.

### Task 9: CORS and deployment on Railway and Vercel

**Files:**
- Modify (in `tonalli-api`): `src/main.ts` (`app.enableCors({ origin: env.FRONTEND_ORIGIN })`), `README.md` ("Deployment" section)
- Create (in `tonalli-api`): `railway.json` (Dockerfile builder, `/health` healthcheck)
- Test (in `tonalli-api`): `test/cors.e2e-spec.ts`

**Interfaces:**
- Consumes: `Env.FRONTEND_ORIGIN` (Task 3), `fetchHealth` and `VITE_API_URL` (Task 8).

- [ ] **Step 1: Failing tests** in `cors.e2e-spec.ts` (with `FRONTEND_ORIGIN=https://app.example.com`):

```ts
it('allows the frontend origin', async () => {
  const res = await request(app.getHttpServer()).get('/health').set('Origin', 'https://app.example.com');
  expect(res.headers['access-control-allow-origin']).toBe('https://app.example.com');
});
it('does not allow other origins', async () => {
  const res = await request(app.getHttpServer()).get('/health').set('Origin', 'https://evil.example.com');
  expect(res.headers['access-control-allow-origin']).toBeUndefined();
});
```

- [ ] **Step 2:** Run: `pnpm test:e2e`. Expected: FAIL; then implement and Expected: PASS.
- [ ] **Step 3 (Itzli):** Create a Railway project on the free plan (no card), add Postgres and the API service from the `tonalli-api` repo. Check in the dashboard how much monthly credit the Free plan gives. M2 has no real data, so it does not matter if Railway deletes the database when the trial ends. Variables: `DATABASE_URL` (reference to Railway's Postgres), `FRONTEND_ORIGIN` (Vercel domain). Run `migration:run` as a pre-start command.
- [ ] **Step 4 (Itzli):** Create a Vercel project (in Itzli's Vercel team) from the `tonalli-web` repo, with `VITE_API_URL` pointing to Railway's public domain. Confirm the team's shared `GITHUB_TOKEN` variable is linked to the project (used by codigo-obsidiana and ixiptla; without it the tokens install fails). Add the `tonalli.codigo-obsidiana.dev` domain to the project and its CNAME record (`cname.vercel-dns.com`) in GoDaddy's DNS; `FRONTEND_ORIGIN` on Railway = `https://tonalli.codigo-obsidiana.dev`.
- [ ] **Step 5: Verify in production.** Open https://tonalli.codigo-obsidiana.dev from the iPhone. Expected: "API: en línea · Base de datos: en línea". On the free plan services sleep after a few idle minutes: measure how long the first response takes after a while without use and note it (the cold start concept, a figure for the post). Run: `curl -s https://<railway-api>/health`. Expected: `{"status":"ok","db":"up"}`.
- [ ] **Step 6:** Note the estimated cost Railway shows after 24 h (a figure for the post) in the learning note.
- [ ] **Step 7: Commit and PR** `feat: restrict cors and deploy` (in `tonalli-api`).

**When M2 closes:** Itzli writes the milestone's learning note, and the M3 plan (security) is written with what was learned.
