# ADR-0002: The API lives on a same-site subdomain, with Railway Hobby from M3

**Status**: Accepted
**Date**: 2026-12-18
**Authors**: Itzli Molina, with Claude
**Deciders**: Itzli Molina

## Context and problem statement

The web app lives on `tonalli.codigo-obsidiana.dev` (Vercel) and the API on Railway. Itzli mostly uses the app in Chrome on the iPhone. On iOS every browser uses WebKit, and WebKit blocks cross-site cookies. If the API stayed on Railway's domain (`*.up.railway.app`), the session cookie would not be sent and login would not work on the iPhone.

Railway's Free plan does not allow custom domains on container services; the 30-day trial and the Hobby plan (5 USD per month) do. The roadmap already moved to Hobby before M4, because the Hevy sync needs a service that does not sleep.

## Decision drivers

- Login has to work in Chrome and Safari on the iPhone (PRD).
- Cost within 200 MXN per month.
- The network should be visible and explainable (learning goal).
- A single entry point to the API for both the web app and Health Auto Export.

## Options considered

- **A. Subdomain `api.tonalli.codigo-obsidiana.dev` with Railway Hobby from the start of M3** (chosen)
- B. Vercel rewrites `/api/*` to Railway from the app's domain
- C. Token in `localStorage` and an `Authorization` header instead of a cookie

## Decision outcome

**Chosen option**: A.
**Reason**: the web app and the API share the same site (`codigo-obsidiana.dev`), so the cookie is first-party and WebKit does not block it. The cost is moving to Hobby one milestone earlier.

**Details:** `CNAME api.tonalli` at GoDaddy pointing to Railway; cookie `HttpOnly`, `Secure`, `SameSite=Lax`, with no `Domain`; CORS only for the web app's origin with `credentials: true`; the API checks the `Origin` header on requests that change data.

### Consequences

**Positive:**
- Login works in any browser without tricks.
- CORS and DNS are configured by hand, so they get learned.
- Health Auto Export and the web app use the same domain.

**Negative:**
- Hobby is paid from M3 instead of M4 (about 5 USD more in total).
- CORS and the `Origin` check need to be configured, which the proxy would avoid.

**Risks:**
- `SameSite=Lax` does not protect against another subdomain of `codigo-obsidiana.dev`. They all belong to Itzli; the `Origin` check covers the rest.

## Options analysis

### A. Subdomain with Hobby
**Pros:** first-party cookie; clear architecture; a single entry point to the API.
**Cons:** cost moves earlier; CORS to configure.

### B. Vercel proxy
**Pros:** free in M3; a single origin and no CORS.
**Cons:** hides the network; one more hop on every call; Health Auto Export would still go straight to Railway, so there would be two entry points.

### C. Token in `localStorage`
**Pros:** no cookies, no WebKit issues.
**Cons:** any XSS can read the token; goes against the recommendation to keep the session in an `HttpOnly` cookie.

## Links

- PRD, iPhone login risk and open question 1: `docs/specs/2026-12-18-tonalli-prd-v1.md`
- Tech spec, section 6: `docs/specs/2026-12-18-tonalli-tech-spec.md`
- Related: ADR-0003 (sessions in Postgres)
