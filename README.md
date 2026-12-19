# tonalli-api

API de **Tonalli**, una app personal de salud que junta en un solo lugar los datos de Apple Salud, Hevy y Renpho, y deja explorarlos por periodo, etapa y ejercicio.

*Tonalli* es una palabra náhuatl ligada a la fuerza vital y a la salud. Ver la entrada en el [Gran Diccionario Náhuatl de la UNAM](https://gdn.iib.unam.mx/).

El proyecto también es un ejercicio de aprendizaje: construir y entender un backend de punta a punta.

## Piezas

- **`tonalli-api`** (este repo): NestJS, TypeORM y Postgres, en Docker. Se despliega en Railway.
- **`tonalli-web`**: la app en React + Vite, en Vercel. Sus tipos se generan del contrato OpenAPI de esta API.

## Documentación

Toda la documentación del proyecto vive aquí:

| Documento | Ruta |
|---|---|
| Diseño | [`docs/specs/2026-12-18-tonalli-design.md`](docs/specs/2026-12-18-tonalli-design.md) |
| PRD v1 | [`docs/specs/2026-12-18-tonalli-prd-v1.md`](docs/specs/2026-12-18-tonalli-prd-v1.md) |
| Tech spec | [`docs/specs/2026-12-18-tonalli-tech-spec.md`](docs/specs/2026-12-18-tonalli-tech-spec.md) |
| Investigación visual | [`docs/specs/2026-12-18-tonalli-investigacion-visual.md`](docs/specs/2026-12-18-tonalli-investigacion-visual.md) |
| Decisiones de arquitectura | [`docs/adr/`](docs/adr/) |
| Hoja de ruta | [`docs/roadmap.md`](docs/roadmap.md) |
| Planes por hito | [`docs/planes/`](docs/planes/) |
| Notas de aprendizaje | [`docs/aprendizajes/`](docs/aprendizajes/) |

## Correr en local

Requisitos: Node 24 (`nvm use` lee `.nvmrc`), pnpm y Docker.

1. Instalar dependencias:

   ```bash
   pnpm install
   ```

2. Crear `.env` a partir de `.env.example` con estos valores locales (no son secretos: la base vive en tu Mac y no tiene datos reales):

   ```
   NODE_ENV=development
   PORT=3000
   DATABASE_URL=postgres://tonalli:tonalli@localhost:5433/tonalli
   FRONTEND_ORIGIN=http://localhost:5173
   ```

3. Levantar Postgres (puerto 5433 en tu Mac, para no chocar con otro Postgres local):

   ```bash
   docker compose up -d --wait db
   ```

4. Correr las migraciones y arrancar la API (se recarga sola al guardar):

   ```bash
   pnpm migration:run
   pnpm start:dev
   ```

   `curl localhost:3000/health` devuelve `{"status":"ok","db":"up"}`, o `503 {"status":"error","db":"down"}` si la base no responde.

5. Pruebas, lint y tipos (las pruebas e2e necesitan el Postgres del paso 3):

   ```bash
   pnpm test
   pnpm lint
   pnpm typecheck
   ```

6. Al terminar, apagar Postgres. Así conserva sus datos; con `docker compose down -v` también los borra:

   ```bash
   docker compose down
   ```

## Licencia

MIT. Ver [`LICENSE`](LICENSE).
