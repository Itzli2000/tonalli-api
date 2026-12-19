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

Requisitos: Node 24 (ver `.nvmrc`) y pnpm.

```bash
pnpm install
```

Arrancar la API en modo desarrollo (se recarga sola al guardar):

```bash
pnpm start:dev
```

Comprobar que responde: `curl localhost:3000/health` devuelve `{"status":"ok"}`.

Pruebas, lint y tipos:

```bash
pnpm test
pnpm lint
pnpm typecheck
```

Postgres en Docker y las variables de entorno se agregan en la Tarea 3 del plan de M2.

## Licencia

MIT. Ver [`LICENSE`](LICENSE).
