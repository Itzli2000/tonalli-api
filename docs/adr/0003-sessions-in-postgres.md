# ADR-0003: Sessions stored in Postgres instead of JWT

**Status**: Accepted
**Date**: 2026-12-18
**Authors**: Itzli Molina, with Claude
**Deciders**: Itzli Molina

## Context and problem statement

Tonalli has a single user, no public sign-up, and stores health data. The login has to live in an `HttpOnly` cookie (ADR-0002). What remains to decide is what that cookie holds: a signed token that validates itself (JWT), or an opaque id that points to a session stored on the server.

The design proposed `factorai-core`'s combination by default: Passport + JWT in a cookie. Learning the day job's backend is part of the goal, but so is understanding every piece without help.

## Decision drivers

- Being able to end a session from the server (lost phone, suspicious session).
- The session should be visible and explainable.
- Maintained libraries, no hand-written cryptography (design, section 8).
- Staying close to the day job when it does not cost clarity.

## Options considered

- **A. Passport local + `express-session` with the session in Postgres (`connect-pg-simple`)** (chosen)
- B. Passport + JWT in an `HttpOnly` cookie, as in `factorai-core`
- C. An external authentication service (Clerk, Auth0, Supabase Auth)

## Decision outcome

**Chosen option**: A.
**Reason**: a session is a row in `user_sessions`: it can be seen in the database, deleted to end it, and needs no list of revoked tokens. With one user, reading the session on every request has no measurable cost.

**Details:** `passport-local` checks the password with argon2id; the `tonalli.sid` cookie lasts 30 days and renews with use; `@nestjs/throttler` limits login to 5 attempts per minute; a global guard requires a session except on public and ingestion routes.

### Consequences

**Positive:**
- Real logout: deleting the row invalidates the cookie immediately.
- Nothing sensitive travels in the cookie, only a meaningless id.
- Passport is the same as at work; only the session strategy changes.

**Negative:**
- One Postgres query per request.
- Different from `factorai-core`'s JWT: JWT has to be studied separately.
- One more table to clean up (`connect-pg-simple` deletes expired sessions).

**Risks:**
- If several services ever validate sessions, they would all have to read the same database. Does not apply to version 1.

## Options analysis

### A. Session in Postgres
**Pros:** revocable; visible; simple to explain.
**Cons:** one query per request; different from work.

### B. JWT in a cookie
**Pros:** same as `factorai-core`; no database hit to validate.
**Cons:** an issued token is valid until it expires; revoking it requires another table, which is exactly what we wanted to avoid.

### C. External service
**Pros:** nothing to maintain; MFA and recovery included.
**Cons:** hides what we want to learn; another account and another provider holding user data; overkill for one person.

## Links

- Tech spec, section 7: `docs/specs/2026-12-18-tonalli-tech-spec.md`
- Related: ADR-0002 (same-site subdomain)
