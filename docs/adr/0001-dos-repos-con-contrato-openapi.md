# ADR-0001: Dos repositorios unidos por un contrato OpenAPI

**Estado**: Aceptado
**Fecha**: 2026-12-18
**Autores**: Itzli Molina, con Claude
**Decide**: Itzli Molina

## Contexto y problema

Tonalli tiene una API (NestJS, Docker, Postgres, en Railway) y una web (React + Vite, en Vercel). El primer diseño los ponía en un monorepo pnpm (`apps/api`, `apps/web`, `packages/shared`), sobre todo para compartir los tipos de las respuestas entre los dos lados.

Antes de crear el primer repo, Itzli pidió revisar esa decisión. En Factora el backend (`factorai-core`) y el front (`factorai-app`) viven en repos separados, y el front genera sus tipos del contrato de la API. Itzli prefiere los monorepos solo para piezas del mismo tipo.

## Factores de decisión

- Que cada repo se despliegue solo: Railway apunta a uno y Vercel al otro, sin configurar subcarpetas.
- Que el front y la API no dejen de coincidir sin que alguien lo note.
- Que el proyecto enseñe qué es un contrato de API, porque aprender backend es la meta principal.
- Parecerse al trabajo, para que lo aprendido sirva allá.

## Opciones consideradas

- **A. Dos repos (`tonalli-api` y `tonalli-web`) y un contrato OpenAPI** (elegida)
- B. Monorepo pnpm con un paquete de tipos compartidos
- C. Monorepo con Nx

## Resultado

**Opción elegida**: A.
**Razón**: el contrato OpenAPI cubre la única ventaja real del monorepo (los tipos compartidos) y enseña el concepto de contrato. Además, cada repo se despliega sin configuración extra, igual que en Factora.

**Cómo funciona:** la API publica su OpenAPI con Swagger y `pnpm openapi:export` escribe `openapi.json` en el repo. La web copia ese archivo a mano y genera sus tipos con `openapi-typescript`. La copia se revisa en el diff y nunca se baja en el build. Un cambio que toca los dos lados sale primero en la API y después en la web.

### Consecuencias

**Positivas:**
- Cada repo tiene su CI, sus dependencias y su despliegue, sin acoplarse.
- Si la API cambia una respuesta, el typecheck de la web falla al actualizar el contrato.
- Los docs del proyecto viven en `tonalli-api`, donde está el foco de aprendizaje.

**Negativas:**
- Un cambio que toca los dos lados son dos PRs y un paso manual (copiar el contrato).
- Algunas configuraciones se repiten (lint, TypeScript, CI).

**Riesgos:**
- Olvidar copiar el contrato. Mitigación: el CI de la API falla si `openapi.json` no está al día, y el PR de la web muestra el diff del contrato.

## Análisis de opciones

### A. Dos repos y contrato OpenAPI
**A favor:** despliegue independiente; enseña contratos; igual que Factora.
**En contra:** dos PRs por cambio cruzado; copia manual del contrato.

### B. Monorepo pnpm con tipos compartidos
**A favor:** un solo PR para cambios cruzados; tipos compartidos sin generar nada.
**En contra:** Railway y Vercel necesitan configurar la subcarpeta; los tipos compartidos esconden el contrato en vez de hacerlo explícito.

### C. Monorepo con Nx
**A favor:** caché de tareas y grafo de dependencias.
**En contra:** mucha herramienta para dos proyectos; los créditos de Nx Cloud del trabajo ya se agotaron y la caché local sola no compensa.

## Enlaces

- Diseño, secciones 8 y 9: `docs/specs/2026-12-18-tonalli-design.md`
- Tech spec, sección 11: `docs/specs/2026-12-18-tonalli-tech-spec.md`
