# M3: security before data. Implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Single-user login that works in Chrome and Safari on the iPhone, a token-protected ingestion endpoint, and a tested backup with a real restore, so real health data can safely reach the cloud from M4 on.

**Architecture:** Sessions live in Postgres (`express-session` + `connect-pg-simple`), created by `passport-local` with argon2id passwords. A global guard requires a session on every route except those marked `@Public()` and the ingestion routes, which use a SHA-256 token guard. The API moves to `api.tonalli.codigo-obsidiana.dev` on Railway Hobby so the session cookie is first-party for the web app on `tonalli.codigo-obsidiana.dev`.

**Tech Stack:** NestJS 11, TypeORM 0.3 (hand-written migrations), Postgres 18, `@nestjs/passport` + `passport-local`, `express-session`, `connect-pg-simple`, `argon2`, `@nestjs/throttler`, `helmet`; React 19 + Vite on the web side; Railway Hobby, Vercel, GoDaddy DNS.

**Spec:** `docs/specs/2026-12-18-tonalli-tech-spec.md` (sections 6, 7, 8.1, 11.4, 14, 15), ADR-0002 and ADR-0003.

## Global Constraints

- Each task is one small PR: one concept, under ~200 hand-written lines. The description explains what, why, the discarded alternative and new concepts with links, and has 2 or 3 comprehension questions. Itzli answers, approves and merges; Claude never merges.
- Everything in the repositories is in English; only user-facing text in `tonalli-web` is Spanish (es-MX).
- No `Co-Authored-By` or attribution lines. Conventional Commits.
- No secrets, real health data or real personal data in the repos, PRs, tests or fixtures. Tests use made-up emails such as `user@example.com`.
- Node 24, pnpm 11. Postgres 18 everywhere (production already runs 18).
- Cookie `tonalli.sid`: `HttpOnly`, `Secure` except when `NODE_ENV=development`, `SameSite=Lax`, no `Domain`, 30 days, renewed on every request (`rolling`).
- Passwords: argon2id with the `argon2` library defaults; minimum 12 characters.
- Login rate limit: 5 attempts per minute per IP → `429 RATE_LIMITED`.
- `SESSION_SECRET`: at least 32 characters. `HAE_TOKEN_SHA256`: 64 lowercase hex characters.
- Error body: `{ "error": "CODE", "message": "English text" }`. Codes used in M3: `UNAUTHENTICATED`, `INVALID_CREDENTIALS`, `INVALID_INGEST_TOKEN`, `FORBIDDEN_ORIGIN`, `RATE_LIMITED`, `PAYLOAD_TOO_LARGE`, `INTERNAL`.
- No real data reaches the cloud until Task 9 is done.
- Budget: Railway Hobby (5 USD/month) with a 10 USD spending limit.

## Review Focus

1. **Behind Railway's proxy, the cookie must still be `Secure`:** without `trust proxy`, Express thinks the request is plain HTTP and refuses to send a `Secure` cookie, so login "succeeds" but no session sticks. Tested in Task 3 with `X-Forwarded-Proto: https`.
2. **A deleted or expired session answers 401, never 500:** `/auth/me` with a cookie whose row is gone returns `UNAUTHENTICATED`. Tested in Task 4.
3. **Unknown email and wrong password look the same:** same status, code and message, and argon2 still runs for an unknown email so timing does not reveal which emails exist. Tested in Task 3.
4. **An ingestion token of the wrong length must not crash the guard:** `crypto.timingSafeEqual` throws on buffers of different length; the guard compares SHA-256 digests (always 32 bytes) and answers 401. Tested in Task 6.
5. **The web app tells "not signed in" apart from "API down":** a 401 from `/auth/me` shows the login screen, not "API no disponible". Tested in Task 7.

---

### Task 1: Postgres 18 locally and in CI, and the `users` table

**Files (in `tonalli-api`):**
- Modify: `docker-compose.yml` (`postgres:18`), `.github/workflows/ci.yml` (service `postgres:18`)
- Create: `src/database/migrations/<timestamp>-create-users.ts`, `src/users/user.entity.ts`, `src/users/users.module.ts`, `src/users/users.service.ts`
- Create: `src/cli/create-user.ts`; Modify: `package.json` (`user:create`, `user:create:prod`)
- Test: `src/users/users.service.spec.ts`, `test/users.e2e-spec.ts`

**Interfaces:**
- Produces: `User` entity (`id: string` uuid, `email: string`, `passwordHash: string`, `createdAt: Date`), table `users` exactly as tech spec 8.1 (`citext` email, extension created in the migration). `UsersService.create(email: string, password: string): Promise<User>` (rejects passwords under 12 characters with `Error('Password must be at least 12 characters')`), `UsersService.findByEmail(email: string): Promise<User | null>`, `UsersService.verifyPassword(user: User | null, password: string): Promise<boolean>`.
- `pnpm user:create --email <email>` (dev, ts-node) and `npm run user:create:prod -- --email <email>` (compiled, for `railway ssh`) ask for the password twice without echoing it.

- [ ] **Step 1:** Switch `docker-compose.yml` and the CI service to `postgres:18`; `docker compose down -v && docker compose up -d --wait db`; `pnpm test` passes.
- [ ] **Step 2: Failing tests.** `users.service.spec.ts`: `rejects a password shorter than 12 characters`; `stores an argon2id hash, never the password` (`passwordHash.startsWith('$argon2id$')` and `!== password`). `users.e2e-spec.ts`: `finds a user by email ignoring case` (create `User@Example.com`, find `user@example.com`); `rejects a second user with the same email`.
- [ ] **Step 3:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 4:** Write the migration by hand (`CREATE EXTENSION IF NOT EXISTS citext;` then `CREATE TABLE users …`, with a `down` that drops the table), the entity and the service. `verifyPassword(null, …)` verifies against a fixed dummy argon2 hash and returns `false`, so an unknown email costs the same time as a wrong password.
- [ ] **Step 5:** Implement `src/cli/create-user.ts` with `NestFactory.createApplicationContext(AppModule)` and `node:readline` with hidden input.
- [ ] **Step 6:** `pnpm test`, `pnpm migration:run`, then `pnpm user:create --email user@example.com` creates a row with an argon2id hash. Expected: PASS.
- [ ] **Step 7: Commit and PR** `feat: add users table and create-user command`.

### Task 2: Error format and the global session guard

**Files (in `tonalli-api`):**
- Create: `src/common/api-error.ts`, `src/common/api-exception.filter.ts`, `src/auth/public.decorator.ts`, `src/auth/session-auth.guard.ts`
- Modify: `src/app.module.ts` (register filter and guard as `APP_FILTER` / `APP_GUARD`), `src/health/health.controller.ts` (`@Public()`), `src/openapi.ts` (shared `ApiErrorDto` schema)
- Test: `test/auth-guard.e2e-spec.ts`

**Interfaces:**
- Produces: `class ApiError extends HttpException` with `constructor(code: ApiErrorCode, status: HttpStatus, message: string)`; `type ApiErrorCode` = the codes in Global Constraints. `ApiExceptionFilter` turns `ApiError` into `{ error, message }`, turns unknown errors into `500 { error: 'INTERNAL', message: 'Internal error' }` (details only in the log), and lets other `HttpException`s keep their own body (so `/health`'s 503 stays `{ status, db }`). `@Public()` sets metadata `isPublic`. `SessionAuthGuard` lets `@Public()` routes through and otherwise requires `request.isAuthenticated()`, throwing `ApiError('UNAUTHENTICATED', 401, 'Sign in to continue')`.

- [ ] **Step 1: Failing tests** (`auth-guard.e2e-spec.ts`): `GET /health stays public` (200); `GET /auth/me without a session answers 401 UNAUTHENTICATED` (body `{ error: 'UNAUTHENTICATED', message: 'Sign in to continue' }`, route added as a stub in this task); `an unexpected error answers 500 INTERNAL without details` (test-only controller that throws `new Error('secret detail')`; body must not contain `secret detail`).
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the error class, filter, decorator and guard. Until Task 3 adds sessions, `request.isAuthenticated` is undefined: treat that as not authenticated.
- [ ] **Step 4:** `pnpm test`, `pnpm openapi:export` (contract gains `ApiErrorDto`). Expected: PASS, `openapi.json` committed.
- [ ] **Step 5: Commit and PR** `feat: add error format and session guard`.

### Task 3: Login, logout and sessions in Postgres

**Files (in `tonalli-api`):**
- Create: `src/database/migrations/<timestamp>-create-user-sessions.ts` (connect-pg-simple's schema, tech spec 8.1), `src/auth/auth.module.ts`, `src/auth/auth.controller.ts`, `src/auth/local.strategy.ts`, `src/auth/session.serializer.ts`, `src/auth/dto/login.dto.ts`, `src/auth/dto/me.dto.ts`, `src/auth/session.setup.ts`
- Modify: `src/config/env.validation.ts` (`SESSION_SECRET`), `src/app.setup.ts` (`trust proxy`, session, passport, CORS `credentials: true`), `.env.example`, `test/setup-env.ts`, `.github/workflows/ci.yml` (`SESSION_SECRET` test value)
- Test: `test/auth.e2e-spec.ts`, `src/config/env.validation.spec.ts`

**Interfaces:**
- Consumes: `UsersService` (Task 1), `ApiError`, `@Public()` (Task 2).
- Produces: `POST /auth/login` (`@Public()`, body `LoginDto { email: string; password: string }` validated with class-validator: `@IsEmail()`, `@IsString() @MinLength(1)`) → `200 MeDto { id: string; email: string }` and the `tonalli.sid` cookie; `POST /auth/logout` → `204`, deletes the session row and clears the cookie; `GET /auth/me` → `200 MeDto`. Wrong email or password → `401 ApiError('INVALID_CREDENTIALS', 'Email or password is incorrect')`. `configureSession(app: INestApplication, env: Env): void` in `session.setup.ts`. `Env` gains `SESSION_SECRET: string` (`@MinLength(32)`).

- [ ] **Step 1: Failing tests.** `env.validation.spec.ts`: `throws naming SESSION_SECRET when it is shorter than 32 characters`. `auth.e2e-spec.ts` (user created in `beforeAll` through `UsersService`, `supertest.agent` to keep cookies): `logs in and reads /auth/me with the cookie`; `answers the same 401 for an unknown email and a wrong password` (both `{ error: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' }`); `logout deletes the session row and /auth/me answers 401` (count rows in `user_sessions` before and after); `sets a Secure, HttpOnly, SameSite=Lax cookie behind a proxy` (app built with `NODE_ENV=production`, request with `X-Forwarded-Proto: https`, `set-cookie` contains `Secure`, `HttpOnly`, `SameSite=Lax`, `tonalli.sid`).
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Write the `user_sessions` migration by hand (`createTableIfMissing` stays off: the schema belongs to migrations). Implement `LocalStrategy` (`usernameField: 'email'`, uses `verifyPassword`), the serializer (stores only `user.id`), the controller (`@UseGuards(AuthGuard('local'))` on login, then `req.login`), and `configureSession`: `app.set('trust proxy', 1)`, `express-session` with `connect-pg-simple` on the TypeORM pool, cookie settings from Global Constraints, `saveUninitialized: false`, then `passport.initialize()` and `passport.session()`. CORS gains `credentials: true`.
- [ ] **Step 4:** `pnpm test`, `pnpm openapi:export`. Expected: PASS.
- [ ] **Step 5:** Add `SESSION_SECRET` on Railway (generated with `openssl rand -base64 48`, set by Itzli in the dashboard so it never goes through the chat).
- [ ] **Step 6: Commit and PR** `feat: add login and postgres sessions`.

### Task 4: Session edge cases and login rate limit

**Files (in `tonalli-api`):**
- Modify: `src/auth/auth.module.ts` (`ThrottlerModule.forRoot([{ ttl: 60_000, limit: 5 }])` scoped to login), `src/auth/auth.controller.ts` (`@UseGuards(ThrottlerGuard)` on login only), `src/common/api-exception.filter.ts` (`ThrottlerException` → `429 RATE_LIMITED`)
- Test: `test/auth-limits.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 3's routes.
- Produces: `429 { error: 'RATE_LIMITED', message: 'Too many attempts, try again in a minute' }` on the 6th login attempt within a minute from one IP.

- [ ] **Step 1: Failing tests:** `answers 429 RATE_LIMITED on the sixth attempt in a minute`; `a cookie whose session row was deleted answers 401, not 500` (log in, `DELETE FROM user_sessions`, then `GET /auth/me`); `a tampered cookie answers 401` (change one character of `tonalli.sid`).
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the throttler on login only and map its exception in the filter. Fix whatever the session edge-case tests expose.
- [ ] **Step 4:** `pnpm test`. Expected: PASS.
- [ ] **Step 5: Commit and PR** `feat: rate limit login and harden sessions`.

### Task 5: Origin check and security headers

**Files (in `tonalli-api`):**
- Create: `src/auth/origin.guard.ts`
- Modify: `src/app.module.ts` (second `APP_GUARD` after `SessionAuthGuard`), `src/app.setup.ts` (`helmet()`)
- Test: `test/origin.e2e-spec.ts`

**Interfaces:**
- Consumes: `Env.FRONTEND_ORIGIN`, `ApiError`, `@Public()`.
- Produces: on `POST`, `PUT`, `PATCH` and `DELETE` of non-ingestion routes, a missing or different `Origin` header answers `403 { error: 'FORBIDDEN_ORIGIN', message: 'Request origin not allowed' }`. Ingestion routes (path prefix `/ingest/`) are exempt.

- [ ] **Step 1: Failing tests:** `POST /auth/logout from another origin answers 403 FORBIDDEN_ORIGIN`; `POST /auth/logout without Origin answers 403`; `POST /auth/login from the frontend origin works`; `GET requests are not checked`; `responses carry helmet headers` (`x-content-type-options: nosniff`).
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the guard and add `helmet()` in `configureApp` (Swagger UI at `/docs` must still load: check it in the browser; relax only helmet's CSP for `/docs` if needed).
- [ ] **Step 4:** `pnpm test`; open `localhost:3000/docs`. Expected: PASS and docs render.
- [ ] **Step 5: Commit and PR** `feat: check request origin and add security headers`.

### Task 6: Health Auto Export token and a receiving stub

Done early on purpose: Health Auto Export's trial ends on **2026-12-25**, and tech spec open question 3 (custom `Authorization` header, retries on error) can only be answered with a real endpoint.

**Files (in `tonalli-api`):**
- Create: `src/ingest/ingest.module.ts`, `src/ingest/ingest-token.guard.ts`, `src/ingest/ingest.controller.ts`
- Modify: `src/config/env.validation.ts` (`HAE_TOKEN_SHA256`, regex `^[a-f0-9]{64}$`), `src/app.setup.ts` (5 MB JSON limit on `/ingest`), `.env.example`, `test/setup-env.ts`, `.github/workflows/ci.yml`
- Test: `test/ingest-token.e2e-spec.ts`

**Interfaces:**
- Produces: `IngestTokenGuard` reads `Authorization: Bearer <token>`, hashes it with SHA-256 and compares with `HAE_TOKEN_SHA256` using `crypto.timingSafeEqual` on the two 32-byte digests; otherwise `401 { error: 'INVALID_INGEST_TOKEN', message: 'Missing or invalid ingestion token' }`. `POST /ingest/health-auto-export` (`@Public()` for the session guard, protected by `IngestTokenGuard`) answers `202 { received: true, metrics: number, workouts: number }` and stores nothing; it logs only those two counts. Bodies over 5 MB answer `413 PAYLOAD_TOO_LARGE`.

- [ ] **Step 1: Failing tests:** `accepts the right token and counts metrics and workouts` (made-up body `{ data: { metrics: [{}, {}], workouts: [{}] } }` → `202 { received: true, metrics: 2, workouts: 1 }`); `answers 401 without a token`; `answers 401 for a wrong token of a different length` (no exception); `does not need a session or an Origin header`.
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Implement guard, module and controller.
- [ ] **Step 4:** `pnpm test`, `pnpm openapi:export`. Expected: PASS.
- [ ] **Step 5 (Itzli):** Generate a token on the Mac (`openssl rand -hex 32`), store its SHA-256 (`printf %s "$TOKEN" | shasum -a 256`) as `HAE_TOKEN_SHA256` on Railway, and put `Authorization: Bearer <token>` in one Health Auto Export automation pointing to `https://<api>/ingest/health-auto-export`. Send one export manually. Expected: Railway logs show the two counts. Then send one with a wrong token and check Health Auto Export's log: does it report the 401, and does it retry? Answer open question 3 in the tech spec.
- [ ] **Step 6: Commit and PR** `feat: add ingestion token and receiving stub`.

### Task 7: Login screen in the web app

**Files (in `tonalli-web`):**
- Modify: `contract/openapi.json` (copied from the API after Tasks 2-6), `src/api/contract.d.ts` (regenerated)
- Create: `src/api/auth.ts`, `src/components/LoginForm.tsx`, `src/components/AuthGate.tsx`, tests next to each
- Modify: `src/App.tsx`, `src/api/health.ts` (`credentials: 'include'`)

**Interfaces:**
- Consumes: `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` and `ApiErrorDto` from the contract.
- Produces: `getMe(baseUrl: string): Promise<Me | null>` (resolves `null` on 401, rejects on anything else), `login(baseUrl: string, email: string, password: string): Promise<Me>` (rejects with the API's `error` code), `logout(baseUrl: string): Promise<void>`; every call uses `credentials: 'include'`. `<AuthGate>` renders "Comprobando tu sesión…", `<LoginForm>` on `null`, or its children plus a "Cerrar sesión" button. `<LoginForm>` uses native HTML validation (`type="email"`, `required`, `minLength={12}`) and maps `INVALID_CREDENTIALS` → "Correo o contraseña incorrectos", `RATE_LIMITED` → "Demasiados intentos. Espera un minuto.", anything else → "No se pudo iniciar sesión. Intenta de nuevo." The Zod decision (tech spec section 12 note) waits for the first larger form.

- [ ] **Step 1: Failing tests:** `AuthGate shows the login form when /auth/me answers 401`; `AuthGate shows "API no disponible" when the API is unreachable` (Review Focus 5); `LoginForm shows the Spanish message for INVALID_CREDENTIALS`; `after a successful login the app content appears`; `logout returns to the login form`.
- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL.
- [ ] **Step 3:** Copy the contract, `pnpm gen:contract`, implement.
- [ ] **Step 4:** `pnpm test && pnpm typecheck`. Locally with the API running (Vite proxy also forwards `/auth`), log in with the user from Task 1. Expected: PASS and the full flow works.
- [ ] **Step 5: Commit and PR** `feat: add login screen`.

### Task 8: Railway Hobby and `api.tonalli.codigo-obsidiana.dev`

**Files:** none in code except `tonalli-api/README.md` (Deployment section) and `tonalli-web` Vercel settings.

- [ ] **Step 1 (Itzli):** Upgrade the Railway workspace to Hobby and set a 10 USD spending limit. *Deferred: the trial already allows one custom domain; upgrade before the trial or its credit runs out.*
- [x] **Step 2:** Add the custom domain `api.tonalli.codigo-obsidiana.dev` to the `tonalli-api` service (target port 8080) and the CNAME Railway gives in GoDaddy. Wait for the certificate.
- [x] **Step 3:** In Vercel, set `VITE_API_URL=https://api.tonalli.codigo-obsidiana.dev` for Production and Preview and redeploy.
- [x] **Step 4:** Create the production user: `railway ssh` into `tonalli-api`, `npm run user:create:prod -- --email <Itzli's email>`; the password is typed by Itzli only.
- [x] **Step 5: Verify on the iPhone (Itzli), in Chrome and in Safari:** log in on `https://tonalli.codigo-obsidiana.dev`, close the tab, reopen it: still signed in. Log out: back to the form. Expected: works in both browsers (ADR-0002 proven).
- [x] **Step 6:** Update the README's Deployment section (custom domain, Hobby, the 8080 target port). **Commit and PR** `docs: document custom domain and hobby plan`.

### Task 9: Backups with a real restore

**Files (in `tonalli-api`):**
- Create: `docs/runbooks/backups.md`, `scripts/backup-db.sh`

**Interfaces:**
- Produces: `scripts/backup-db.sh <output-dir>` runs `pg_dump --format=custom` against `DATABASE_PUBLIC_URL` (read from the environment, never an argument) and encrypts the dump with `age -r <Itzli's public key>` into `tonalli-YYYY-MM-DD.dump.age`; it never writes an unencrypted file to disk.

- [ ] ~~**Step 1 (Itzli, dashboard):** On the `Postgres` service → Backups, turn on the **daily** and **weekly** schedules (kept 6 and 27 days). Create one manual backup.~~ *Dropped: Railway backups (manual and scheduled) are a Pro feature, and Hobby has none. Itzli chose the encrypted dump as the only backup, weekly.*
- [ ] ~~**Step 2: Restore drill on Railway:** "Restore into new service" from the manual backup; in the copy, `SELECT email, created_at FROM users;` shows the production user. Delete the copy. Note how long it took.~~ *Dropped with Step 1; the restore drill is the local one in Step 3.*
- [x] **Step 3: Encrypted dump (the only backup):** the database has no public access (tech spec section 14), so the runbook opens a TCP proxy on the `Postgres` service only for the dump and deletes it right after. Write `backup-db.sh` and run it once; restore the decrypted dump into the local Postgres (`pg_restore -d …`) and check the `users` row. Write both procedures, step by step, in `docs/runbooks/backups.md`, including that wiping the Railway volume deletes its backups, which is why the monthly encrypted dump exists.
- [x] **Step 4: Commit and PR** `docs: add backup runbook and encrypted dump script`.

  *Done 2026-12-20, in two PRs: #19 (`backup-db.sh` and the runbook) and `feat: back up production through a temporary proxy` (`backup-prod.sh` opens and always closes the proxy, builds the URL from `PG*` variables because there is no `DATABASE_PUBLIC_URL`, and a weekly scheduled task runs it). First production backup restored locally with no errors; see the drill log in the runbook. Railway's restore into the production service is still not rehearsed.*

**When M3 closes:** the M3 learning note, tech spec open questions 1 and 3 marked answered, and the M4 plan (Hevy). Only from then on may real data reach the cloud.
