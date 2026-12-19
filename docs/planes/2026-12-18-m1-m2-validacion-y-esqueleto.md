# M1 y M2: validación de datos y esqueleto de punta a punta. Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Confirmar con datos reales cómo llegan Apple Salud y Hevy, y tener una app mínima desplegada (API Nest + Postgres en Railway, web React en Vercel) que muestra si la API y la base están vivas.

**Architecture:** Dos repositorios. `tonalli-api`: NestJS 11 sobre Express, TypeORM y Postgres, con los docs del proyecto; Postgres en Docker Compose para desarrollo; se despliega como contenedor en Railway junto a su Postgres. `tonalli-web`: React + Vite con los tokens de Código Obsidiana, en Vercel Hobby. La API publica su contrato OpenAPI (`openapi.json`) y la web genera sus tipos a partir de él. La web llama a `GET /health` de la API.

**Cambio 2026-12-18:** el plan original era un monorepo (`apps/api`, `apps/web`, `packages/shared`). Se cambió a dos repos antes de empezar la Tarea 1; ver la sección 8 del diseño.

**Tech Stack:** Node 24 LTS, pnpm 10, TypeScript, NestJS 11, @nestjs/config, @nestjs/swagger, TypeORM 0.3, pg, class-validator, Jest + supertest, Postgres 17, Docker, React 19 + Vite + Vitest + Testing Library, Tailwind 4, @codigo-obsidiana/design-tokens 3 y @codigo-obsidiana/themes, openapi-typescript, GitHub Actions, Railway, Vercel.

**Spec:** `docs/specs/2026-12-18-tonalli-design.md` (y `docs/roadmap.md`).

## Global Constraints

- Cada tarea es un PR chico: un concepto, menos de ~200 líneas propias. La descripción del PR explica qué, por qué, la alternativa descartada y los conceptos nuevos con enlaces a la documentación oficial, y trae 2 o 3 preguntas de comprensión sobre su propio código. Itzli responde, aprueba y hace merge; Claude nunca hace merge.
- Commits y PRs sin `Co-Authored-By` ni línea de atribución (preferencia de Itzli). Mensajes en formato Conventional Commits.
- Código, tablas y variables en inglés; interfaz, README y documentación en español.
- Ningún secreto ni dato real de salud en el repo. `.env` ignorado; `.env.example` sin valores.
- Presupuesto: M1 y M2 en el plan gratuito de Railway (prueba de 30 días y luego plan Free). Se sube a Hobby (5 USD) antes de M4. Cuando se suba, límite de gasto que no pase de 200 MXN al mes (unos 10 USD). Vercel en Hobby.
- Crear cuentas, repos remotos y configurar servicios externos lo hace Itzli (o Claude con su OK explícito en ese momento).
- Nombre del proyecto: `tonalli`. Repos `tonalli-api` y `tonalli-web` (privados, cuenta `Itzli2000`), clonados en `~/Documents/Github/`. Frontend en `tonalli.codigo-obsidiana.dev`.
- Cuando un cambio toca los dos repos, primero va el PR de la API y luego el de la web.

## Review Focus

1. **Falta una variable de entorno en Railway:** la API no debe arrancar a medias; debe fallar al iniciar con un mensaje que nombre la variable. Prueba en Tarea 3.
2. **La base no responde:** `GET /health` responde 503 con `db: "down"`, no se cae el proceso. Prueba en Tarea 3.
3. **Petición desde otro sitio:** CORS solo acepta el origen del frontend configurado. Prueba en Tarea 9.
4. **La API está caída o tarda:** la web muestra "API no disponible", nunca una pantalla en blanco. Prueba en Tarea 8.
5. **Un `.env` se cuela al repo:** CI falla si algún archivo `.env` (que no sea `.env.example`) está versionado, en los dos repos. Pasos en Tareas 5 y 7.
6. **El front y la API dejan de coincidir:** los tipos de la web salen del `openapi.json` de la API; si la API cambia una respuesta, el typecheck de la web falla al actualizar el contrato. Prueba en Tarea 8.

---

### Tarea 0 (M1): Validación con datos reales

Sin código de la app; el resultado es texto en el diseño. Itzli hace los pasos con su teléfono y su llave; Claude analiza lo que salga sin que la llave pase por el chat.

- [ ] **Paso 1: Exportar una muestra de Health Auto Export.** En la app, exportación manual en formato JSON de los últimos 7 días, con: pasos, calorías activas, calorías basales, minutos de ejercicio, sueño, FC en reposo, HRV, VO2max, peso, % de grasa y entrenos. Agregación diaria para métricas, y una segunda exportación sin agregar (registros individuales). Guardar en `~/Desktop/muestras-salud/` (fuera de cualquier repo).
- [ ] **Paso 2: Pedir una muestra de Hevy.** Con la llave en una variable de entorno de la terminal (no escrita en el chat): `curl -H "api-key: $HEVY_API_KEY" "https://api.hevyapp.com/v1/workouts?page=1&pageSize=5" > ~/Desktop/muestras-salud/hevy-workouts.json`, y lo mismo para `/v1/workout_events?page=1&pageSize=5&since=2026-12-01T00:00:00Z` y `/v1/exercise_templates?page=1&pageSize=5`.
- [ ] **Paso 3: Responder las preguntas de la sección 7 del diseño** comparando la muestra agregada contra el número que muestra la app Salud para los mismos días:
  - ¿Los pasos diarios agregados coinciden con la app Salud (ya deduplicados) o con la suma de reloj + iPhone?
  - ¿Cada registro trae su fuente (Apple Watch, iPhone, Renpho)?
  - ¿Los entrenos de Hevy aparecen también en Salud?
  - ¿Cómo viene el sueño (por fases, por noche, a qué día se asigna)?
  - ¿En qué zona horaria vienen las fechas?
  - ¿Hevy trae el grupo muscular en el catálogo de ejercicios? ¿Cuántas páginas tiene tu historial?
- [ ] **Paso 4: Actualizar la sección 7 del diseño** con las respuestas, confirmando o cambiando las reglas 2 y 7. Esa versión del diseño es la que entra a `tonalli-api` en la Tarea 1.

---

### Tarea 1: Repo `tonalli-api` y base

**Files (en `tonalli-api`):**
- Create: `package.json`, `tsconfig.json`, `.gitignore`, `.nvmrc`, `.env.example`, `README.md`, `LICENSE` (MIT), `docs/` (diseño, hoja de ruta y este plan), `docs/aprendizajes/.gitkeep`

**Interfaces:**
- Produces: scripts `pnpm test`, `pnpm lint`, `pnpm typecheck` (se llenan en la Tarea 2); `.nvmrc` con `24`; campo `packageManager` con pnpm 10.

- [ ] **Paso 1:** Itzli crea el repo privado `tonalli-api` en GitHub (o Claude con `gh`, con su OK) y se clona en `~/Documents/Github/tonalli-api`.
- [ ] **Paso 2:** Crear los archivos de arriba. `.gitignore` incluye `node_modules`, `dist`, `.env`, `.env.*` con excepción `!.env.example`, `coverage`. README en español: qué es Tonalli, que el front vive en `tonalli-web`, cómo correrlo local (se completa en tareas siguientes), enlace al diseño.
- [ ] **Paso 3: Verificar.** Run: `pnpm install && git status`. Expected: instala sin errores; `git status` no lista `.env`.
- [ ] **Paso 4: Commit y PR** `chore: initial project setup`.

### Tarea 2: API Nest mínima con `GET /health`

**Files (en `tonalli-api`):**
- Create: proyecto Nest en la raíz: `src/main.ts`, `src/app.module.ts`, `src/health/health.controller.ts`, `src/health/health.module.ts`, `test/health.e2e-spec.ts`, `jest.config.ts`, `nest-cli.json`

**Interfaces:**
- Produces: `GET /health` → 200 `{ "status": "ok" }`. `main.ts` escucha en `process.env.PORT ?? 3000`. Módulo `HealthModule` que la Tarea 3 extiende.

- [ ] **Paso 1: Prueba que falla** en `test/health.e2e-spec.ts`:

```ts
it('GET /health responds ok', async () => {
  const res = await request(app.getHttpServer()).get('/health');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ status: 'ok' });
});
```

- [ ] **Paso 2:** Run: `pnpm test:e2e`. Expected: FAIL (404).
- [ ] **Paso 3:** Implementar `HealthController.check(): { status: 'ok' }` con `@Get()` en `@Controller('health')`.
- [ ] **Paso 4:** Run: `pnpm test:e2e`. Expected: PASS.
- [ ] **Paso 5: Commit y PR** `feat: add health endpoint`.

### Tarea 3: Configuración validada y Postgres con TypeORM

**Files (en `tonalli-api`):**
- Create: `docker-compose.yml` (servicio `db`: `postgres:17`, puerto 5432, volumen `pgdata`), `src/config/env.validation.ts`, `src/database/data-source.ts`, `src/database/database.module.ts`
- Modify: `src/app.module.ts`, `src/health/health.controller.ts`, `.env.example`, `README.md`
- Test: `src/config/env.validation.spec.ts`, `test/health.e2e-spec.ts`

**Interfaces:**
- Consumes: `HealthModule` de la Tarea 2.
- Produces: `validateEnv(config: Record<string, unknown>): Env` con `Env = { DATABASE_URL: string; PORT: number; FRONTEND_ORIGIN: string }` (PORT por defecto 3000). `AppDataSource` exportado desde `data-source.ts` para el CLI de migraciones. Scripts `migration:generate`, `migration:run`. `GET /health` → 200 `{ status: 'ok', db: 'up' }` o 503 `{ status: 'error', db: 'down' }`.

- [ ] **Paso 1: Pruebas que fallan** en `env.validation.spec.ts`:

```ts
it('throws naming DATABASE_URL when it is missing', () => {
  expect(() => validateEnv({ FRONTEND_ORIGIN: 'http://localhost:5173' }))
    .toThrow(/DATABASE_URL/);
});
it('defaults PORT to 3000', () => {
  expect(validateEnv({ DATABASE_URL: 'postgres://u:p@localhost:5432/db', FRONTEND_ORIGIN: 'http://localhost:5173' }).PORT).toBe(3000);
});
```

y en `health.e2e-spec.ts`, la prueba existente cambia a `expect(res.body).toEqual({ status: 'ok', db: 'up' })`, más:

```ts
it('GET /health responds 503 when the database is down', async () => {
  jest.spyOn(dataSource, 'query').mockRejectedValueOnce(new Error('connection refused'));
  const res = await request(app.getHttpServer()).get('/health');
  expect(res.status).toBe(503);
  expect(res.body).toEqual({ status: 'error', db: 'down' });
});
```

- [ ] **Paso 2:** Run: `docker compose up -d db && pnpm test && pnpm test:e2e`. Expected: FAIL.
- [ ] **Paso 3:** Implementar `validateEnv` con class-validator (`plainToInstance` + `validateSync`) y conectarlo en `ConfigModule.forRoot({ validate: validateEnv })`. `TypeOrmModule.forRootAsync` con `url: DATABASE_URL`, `synchronize: false`, `migrations` en `src/database/migrations`. El health check hace `dataSource.query('SELECT 1')`; si falla responde 503 con `HttpException`.
- [ ] **Paso 4:** Run las mismas pruebas. Expected: PASS. Además `pnpm migration:run` termina sin error.
- [ ] **Paso 5: Commit y PR** `feat: validate env and connect to postgres`.

### Tarea 4: Imagen Docker de la API

**Files (en `tonalli-api`):**
- Create: `Dockerfile` (multi-stage: `node:24-alpine` build con pnpm, imagen final solo con `dist` y dependencias de producción, usuario no root, `CMD ["node", "dist/main.js"]`), `.dockerignore`
- Modify: `docker-compose.yml` (servicio `api` construido desde el Dockerfile, depende de `db`), `README.md`

**Interfaces:**
- Produces: imagen que arranca con `DATABASE_URL`, `PORT`, `FRONTEND_ORIGIN`; Railway la construye desde el `Dockerfile` de la raíz.

- [ ] **Paso 1:** Run: `docker compose up --build -d && curl -s localhost:3000/health`. Expected: `{"status":"ok","db":"up"}`.
- [ ] **Paso 2:** Run: `docker compose stop db && curl -s -o /dev/null -w '%{http_code}' localhost:3000/health`. Expected: `503`, y `docker compose ps` muestra `api` todavía corriendo.
- [ ] **Paso 3:** Run: `docker image ls` y anotar el tamaño de la imagen en la descripción del PR (cifra para el post).
- [ ] **Paso 4: Commit y PR** `build: add production dockerfile`.

### Tarea 5: CI de `tonalli-api` en GitHub Actions

**Files (en `tonalli-api`):**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Produces: job en cada push y PR con Node 24 y pnpm: `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, e2e contra un servicio `postgres:17` del propio workflow, y el chequeo de secretos.

- [ ] **Paso 1:** Escribir el workflow. Paso de secretos:

```bash
if git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.env\.example$'; then echo "Archivo .env versionado"; exit 1; fi
```

- [ ] **Paso 2:** Verificar en una rama de prueba que un `.env` versionado hace fallar el job (y borrar la rama).
- [ ] **Paso 3:** Abrir el PR y confirmar que el check queda en verde. Itzli activa en GitHub la protección de `main` exigiendo este check.
- [ ] **Paso 4: Commit y PR** `ci: add checks workflow`.

### Tarea 6: Contrato OpenAPI de la API

**Files (en `tonalli-api`):**
- Create: `src/openapi.ts` (arma el documento con `SwaggerModule.createDocument`), `scripts/export-openapi.ts`, `openapi.json` (versionado)
- Modify: `src/main.ts` (Swagger UI en `/docs`), `src/health/health.controller.ts` (DTO de respuesta con `@ApiProperty` y `@ApiResponse` para 200 y 503), `package.json` (script `openapi:export`), `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `GET /health` de la Tarea 3.
- Produces: `openapi.json` en la raíz con el esquema de `/health` (200 `{ status, db }` y 503). Script `pnpm openapi:export`. CI falla si `openapi.json` no coincide con el código (se exporta y se compara con `git diff --exit-code openapi.json`).

- [ ] **Paso 1: Prueba que falla** en `test/openapi.e2e-spec.ts`: el documento generado tiene `paths['/health'].get.responses` con `200` y `503`.
- [ ] **Paso 2:** Run: `pnpm test:e2e`. Expected: FAIL.
- [ ] **Paso 3:** Implementar el DTO, los decoradores y el script de exportación (mismo patrón que `openapi:export` de factorai-core).
- [ ] **Paso 4:** Run: `pnpm test:e2e && pnpm openapi:export && git diff --exit-code openapi.json`. Expected: PASS y sin diff después de versionar el archivo. Abrir `localhost:3000/docs` y ver el endpoint.
- [ ] **Paso 5: Commit y PR** `feat: publish openapi contract`.

### Tarea 7: Repo `tonalli-web` con la línea visual de Código Obsidiana

**Files (en `tonalli-web`):**
- Create: proyecto Vite React TS en la raíz, `.npmrc` (`@codigo-obsidiana:registry=https://npm.pkg.github.com` y `//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}`, igual que codigo-obsidiana), `src/styles/global.css` (Tailwind 4 + `@import "@codigo-obsidiana/design-tokens/obsidiana/css"` + preset de `@codigo-obsidiana/themes`), `.gitignore`, `.nvmrc`, `.env.example` (`VITE_API_URL=`), `README.md`, `LICENSE` (MIT), `.github/workflows/ci.yml`

**Interfaces:**
- Produces: página base con tipografía y colores de la marca `obsidiana`; scripts `pnpm test` (Vitest + Testing Library), `pnpm lint`, `pnpm typecheck`; CI con los mismos pasos que la API (incluido el chequeo de `.env`), con `GITHUB_TOKEN` del workflow (permiso `packages: read`) para instalar los paquetes.

- [ ] **Paso 1:** Itzli crea el repo privado `tonalli-web` (o Claude con `gh`, con su OK) y se clona en `~/Documents/Github/tonalli-web`.
- [ ] **Paso 2:** Crear el proyecto y los archivos de arriba. Elegir el preset de `themes` (shadcn por defecto) y anotarlo en la descripción del PR. README en español con enlace a los docs de `tonalli-api`.
- [ ] **Paso 3: Verificar.** Run: `pnpm install && pnpm build && pnpm test`. Expected: instala los paquetes de GitHub Packages, compila y pasa. `pnpm dev` muestra la página con los colores y fuentes de Código Obsidiana.
- [ ] **Paso 4:** Abrir el PR y confirmar que el CI queda en verde. Itzli protege `main` exigiendo el check.
- [ ] **Paso 5: Commit y PR** `chore: initial web setup with codigo obsidiana tokens`.

### Tarea 8: Web que muestra el estado de la API

**Files (en `tonalli-web`):**
- Create: `contract/openapi.json` (copia del de `tonalli-api`), `scripts/gen-contract.mjs`, `src/api/contract.d.ts` (generado con `openapi-typescript`), `src/api/health.ts`, `src/components/HealthStatus.tsx`, `src/components/HealthStatus.test.tsx`
- Modify: `package.json` (scripts `gen:contract` y `verify:contract`), `vite.config.ts` (proxy `/health` → `localhost:3000` en desarrollo), `.github/workflows/ci.yml` (corre `verify:contract`)

**Interfaces:**
- Consumes: `openapi.json` de la Tarea 6.
- Produces: `fetchHealth(baseUrl: string, timeoutMs = 5000): Promise<HealthResponse>`, con `HealthResponse` tomado del contrato generado, que rechaza si la respuesta no es 2xx o pasa el tiempo. Variable `VITE_API_URL`. `<HealthStatus />` muestra "API: en línea · Base de datos: en línea", "Base de datos: caída" (503) o "API no disponible" (error o timeout).

- [ ] **Paso 1: Pruebas que fallan** en `HealthStatus.test.tsx` (con `fetch` simulado):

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

- [ ] **Paso 2:** Run: `pnpm test`. Expected: FAIL.
- [ ] **Paso 3:** Copiar `openapi.json` de `tonalli-api`, correr `pnpm gen:contract` e implementar `fetchHealth` (con `AbortController` para el timeout) y `HealthStatus` con los componentes del tema. Diseño mínimo, legible en el iPhone.
- [ ] **Paso 4:** Run: `pnpm test && pnpm typecheck`. Expected: PASS. Con `docker compose up` en `tonalli-api` y `pnpm dev` aquí, la página muestra ambos en línea (vía el proxy de Vite).
- [ ] **Paso 5: Probar el contrato.** En una rama local, cambiar `db` por `database` en la copia de `openapi.json` y regenerar. Expected: `pnpm typecheck` falla en `HealthStatus`. Revertir. Anotar el resultado en el PR.
- [ ] **Paso 6: Commit y PR** `feat: show api health`.

### Tarea 9: CORS y despliegue en Railway y Vercel

**Files:**
- Modify (en `tonalli-api`): `src/main.ts` (`app.enableCors({ origin: env.FRONTEND_ORIGIN })`), `README.md` (sección "Despliegue")
- Create (en `tonalli-api`): `railway.json` (builder Dockerfile, healthcheck `/health`)
- Test (en `tonalli-api`): `test/cors.e2e-spec.ts`

**Interfaces:**
- Consumes: `Env.FRONTEND_ORIGIN` (Tarea 3), `fetchHealth` y `VITE_API_URL` (Tarea 8).

- [ ] **Paso 1: Pruebas que fallan** en `cors.e2e-spec.ts` (con `FRONTEND_ORIGIN=https://app.example.com`):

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

- [ ] **Paso 2:** Run: `pnpm test:e2e`. Expected: FAIL; luego implementar y Expected: PASS.
- [ ] **Paso 3 (Itzli):** Crear proyecto en Railway en el plan gratuito (sin tarjeta), agregar Postgres y el servicio de la API desde el repo `tonalli-api`. Revisar en el panel cuánto crédito mensual da el plan Free. En M2 no hay datos reales, así que no importa si Railway borra la base al terminar la prueba. Variables: `DATABASE_URL` (referencia al Postgres de Railway), `FRONTEND_ORIGIN` (dominio de Vercel). Ejecutar `migration:run` como comando previo al arranque.
- [ ] **Paso 4 (Itzli):** Crear proyecto en Vercel (en el equipo de Vercel de Itzli) desde el repo `tonalli-web`, con `VITE_API_URL` apuntando al dominio público de Railway. Confirmar que la variable compartida `GITHUB_TOKEN` del equipo queda ligada al proyecto (la usan codigo-obsidiana e ixiptla; sin ella falla la instalación de los tokens). Agregar el dominio `tonalli.codigo-obsidiana.dev` al proyecto y su registro CNAME (`cname.vercel-dns.com`) en el DNS de GoDaddy; `FRONTEND_ORIGIN` en Railway = `https://tonalli.codigo-obsidiana.dev`.
- [ ] **Paso 5: Verificar en producción.** Abrir https://tonalli.codigo-obsidiana.dev desde el iPhone. Expected: "API: en línea · Base de datos: en línea". En el plan gratuito los servicios se duermen tras unos minutos sin uso: medir cuánto tarda la primera respuesta después de un rato sin uso y anotarlo (concepto de arranque en frío, cifra para el post). Run: `curl -s https://<api-railway>/health`. Expected: `{"status":"ok","db":"up"}`.
- [ ] **Paso 6:** Anotar el costo estimado que muestra Railway tras 24 h (cifra para el post) en la nota de aprendizaje.
- [ ] **Paso 7: Commit y PR** `feat: restrict cors and deploy` (en `tonalli-api`).

**Al cerrar M2:** Itzli escribe la nota de aprendizaje del hito y se escribe el plan de M3 (seguridad) con lo aprendido.
