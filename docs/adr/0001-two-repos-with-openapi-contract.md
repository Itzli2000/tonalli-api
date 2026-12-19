# ADR-0001: Two repositories joined by an OpenAPI contract

**Status**: Accepted
**Date**: 2026-12-18
**Authors**: Itzli Molina, with Claude
**Deciders**: Itzli Molina

## Context and problem statement

Tonalli has an API (NestJS, Docker, Postgres, on Railway) and a web app (React + Vite, on Vercel). The first design placed them in a pnpm monorepo (`apps/api`, `apps/web`, `packages/shared`), mainly to share response types between both sides.

Before creating the first repo, Itzli asked to revisit that decision. At Factora, the backend (`factorai-core`) and the frontend (`factorai-app`) live in separate repos, and the frontend generates its types from the API contract. Itzli prefers monorepos only for pieces of the same kind.

## Decision drivers

- Each repo deploys on its own: Railway points to one and Vercel to the other, with no subfolder configuration.
- The frontend and the API must not drift apart without anyone noticing.
- The project should teach what an API contract is, because learning backend is the main goal.
- Staying close to the day job, so what is learned here applies there.

## Options considered

- **A. Two repos (`tonalli-api` and `tonalli-web`) and an OpenAPI contract** (chosen)
- B. pnpm monorepo with a shared types package
- C. Monorepo with Nx

## Decision outcome

**Chosen option**: A.
**Reason**: the OpenAPI contract covers the only real advantage of the monorepo (shared types) and teaches the concept of a contract. Each repo also deploys with no extra configuration, as at Factora.

**How it works:** the API publishes its OpenAPI document with Swagger, and `pnpm openapi:export` writes `openapi.json` into the repo. The web app copies that file by hand and generates its types with `openapi-typescript`. The copy is reviewed in the diff and is never downloaded during the build. A change that touches both sides ships in the API first and then in the web app.

### Consequences

**Positive:**
- Each repo has its own CI, dependencies and deployment, without coupling.
- If the API changes a response, the web app's typecheck fails when the contract is updated.
- The project docs live in `tonalli-api`, where the learning focus is.

**Negative:**
- A change that touches both sides means two PRs and one manual step (copying the contract).
- Some configuration is repeated (lint, TypeScript, CI).

**Risks:**
- Forgetting to copy the contract. Mitigation: the API's CI fails if `openapi.json` is out of date, and the web PR shows the contract diff.

## Options analysis

### A. Two repos and an OpenAPI contract
**Pros:** independent deployment; teaches contracts; same as Factora.
**Cons:** two PRs per cross-cutting change; manual contract copy.

### B. pnpm monorepo with shared types
**Pros:** one PR for cross-cutting changes; shared types with nothing to generate.
**Cons:** Railway and Vercel need the subfolder configured; shared types hide the contract instead of making it explicit.

### C. Monorepo with Nx
**Pros:** task caching and a dependency graph.
**Cons:** a lot of tooling for two projects; local caching alone does not pay off.

## Links

- Design, sections 8 and 9: `docs/specs/2026-12-18-tonalli-design.md`
- Tech spec, section 11: `docs/specs/2026-12-18-tonalli-tech-spec.md`
