# ADR-0006: The Hevy credential is stored per user, encrypted, and set from the app

**Status**: Accepted
**Date**: 2026-12-19
**Authors**: Itzli Molina, with Claude
**Deciders**: Itzli Molina

## Context and problem statement

The tech spec (section 9.3) reads Hevy's personal API key from a Railway variable, `HEVY_API_KEY`. That works for one user, but changing the key means opening Railway's dashboard, and the design keeps the door open to more users later.

Hevy's developer site (updated December 2026) separates two ways in: a **personal API key**, for your own account and only with Hevy Pro, and **OAuth apps**, for other people's accounts, which Hevy must review and approve before they open to everyone. Its terms also say that apps that continuously mirror Hevy workouts are "generally less likely to receive Approval".

## Decision drivers

- Changing the key without touching infrastructure.
- Ready for more than one user without redesigning the storage.
- A leaked database or backup must not leak the credential.
- The credential never goes back to the browser.

## Options considered

- **A. A `hevy_connections` table: one encrypted credential per user, set from a Settings screen** (chosen)
- B. Keep `HEVY_API_KEY` in Railway's variables (tech spec as written)
- C. Store the key in plain text in the database

## Decision outcome

**Chosen option**: A.
**Reason**: the key lives with its user and is changed from the app, and the table already has the shape an OAuth connection will need. AES-256-GCM with a key that only lives in Railway (`ENCRYPTION_KEY`) keeps the database and its backups useless without that key.

**Details:**
- `hevy_connections (user_id PK, kind 'api_key', secret_ciphertext bytea, secret_last4, hevy_user_id, hevy_username, created_at, updated_at)`. `kind` gains `'oauth'` (with token columns) only if Tonalli ever becomes an approved OAuth app.
- Encryption: AES-256-GCM from `node:crypto`, a fresh 12-byte IV per value, stored as `iv | auth tag | ciphertext`. `ENCRYPTION_KEY` is 32 random bytes in base64, validated at startup.
- `PUT /settings/hevy` checks the key against Hevy (`GET /v1/user/info`) before saving; `GET /settings/hevy` returns only `configured`, the last 4 characters and the Hevy username.

### Consequences

**Positive:**
- No dashboard visit to rotate the key; the app shows whether it is set.
- Learning: encryption at rest, the difference between hashing (the Health Auto Export token, compared) and encrypting (the Hevy key, used again).

**Negative:**
- One more secret to protect: losing `ENCRYPTION_KEY` makes the stored key unreadable (fix: paste the Hevy key again). It goes in 1Password next to the other secrets.
- More code than one environment variable.

**Neutral:**
- Opening Tonalli to others would still need an OAuth app approved by Hevy, which its terms make unlikely for a mirroring app. This ADR does not decide that.

## Discarded options

- **B. Railway variable:** simplest, but the key cannot be changed from the app and the model is single-user by construction.
- **C. Plain text in the database:** any backup or leaked dump would carry a working key to the account.
