# ADR-0002: La API vive en un subdominio del mismo sitio, con Railway Hobby desde M3

**Estado**: Aceptado
**Fecha**: 2026-12-18
**Autores**: Itzli Molina, con Claude
**Decide**: Itzli Molina

## Contexto y problema

La web vive en `tonalli.codigo-obsidiana.dev` (Vercel) y la API en Railway. Itzli usa la app sobre todo en Chrome del iPhone. En iOS todos los navegadores usan WebKit, y WebKit bloquea las cookies de otro sitio. Si la API quedara en el dominio que da Railway (`*.up.railway.app`), la cookie de sesión no viajaría y el login no funcionaría en el iPhone.

El plan Free de Railway no permite dominio propio en servicios con contenedor; la prueba de 30 días y el plan Hobby (5 USD al mes) sí. El roadmap ya pasaba a Hobby antes de M4, porque la sincronización de Hevy necesita un servicio que no se duerma.

## Factores de decisión

- El login tiene que funcionar en Chrome y Safari del iPhone (PRD).
- Costo dentro de 200 MXN al mes.
- Que la red sea visible y explicable (meta de aprendizaje).
- Una sola puerta de entrada a la API para la web y para Health Auto Export.

## Opciones consideradas

- **A. Subdominio `api.tonalli.codigo-obsidiana.dev` con Railway Hobby desde el inicio de M3** (elegida)
- B. Vercel reenvía `/api/*` a Railway desde el dominio de la app
- C. Token en `localStorage` y encabezado `Authorization` en vez de cookie

## Resultado

**Opción elegida**: A.
**Razón**: la web y la API quedan en el mismo sitio (`codigo-obsidiana.dev`), así que la cookie es de primera parte y WebKit no la bloquea. Cuesta adelantar Hobby una sola etapa.

**Detalles:** `CNAME api.tonalli` en GoDaddy hacia Railway; cookie `HttpOnly`, `Secure`, `SameSite=Lax`, sin `Domain`; CORS solo para el origen de la web con `credentials: true`; en peticiones que cambian datos la API revisa el encabezado `Origin`.

### Consecuencias

**Positivas:**
- El login funciona en cualquier navegador sin trucos.
- CORS y DNS se configuran a mano, así que se aprenden.
- Health Auto Export y la web usan el mismo dominio.

**Negativas:**
- Se paga Hobby desde M3 y no desde M4 (unos 5 USD más en total).
- Hay que configurar CORS y la revisión de `Origin`, que con el proxy no harían falta.

**Riesgos:**
- `SameSite=Lax` no protege contra otro subdominio de `codigo-obsidiana.dev`. Todos son de Itzli; la revisión de `Origin` cubre el resto.

## Análisis de opciones

### A. Subdominio con Hobby
**A favor:** cookie de primera parte; arquitectura clara; una sola entrada a la API.
**En contra:** costo adelantado; CORS por configurar.

### B. Proxy de Vercel
**A favor:** gratis en M3; un solo origen y sin CORS.
**En contra:** esconde la red; un salto más en cada llamada; Health Auto Export igual entraría directo por Railway, así que habría dos puertas.

### C. Token en `localStorage`
**A favor:** sin cookies, sin problemas de WebKit.
**En contra:** cualquier XSS lee el token; va contra la recomendación de guardar la sesión en una cookie `HttpOnly`.

## Enlaces

- PRD, riesgo del login en iPhone y pregunta abierta 1: `docs/specs/2026-12-18-tonalli-prd-v1.md`
- Tech spec, sección 6: `docs/specs/2026-12-18-tonalli-tech-spec.md`
- Relacionado: ADR-0003 (sesión en Postgres)
