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

## Language

Everything in this repository is in English. Only the app's user-facing text is in Spanish (Mexico), and it lives in `tonalli-web`.

## License

MIT. See [`LICENSE`](LICENSE).
