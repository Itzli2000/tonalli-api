import { createHash } from 'node:crypto';

// Test values: they point to the Postgres in docker-compose.yml.
process.env.DATABASE_URL ??= 'postgres://tonalli:tonalli@localhost:5433/tonalli';
process.env.FRONTEND_ORIGIN ??= 'http://localhost:5173';
process.env.SESSION_SECRET ??= 'a-test-session-secret-that-is-long-enough';
// base64 of the made-up 32 characters 'test-encryption-key-not-a-secret'.
process.env.ENCRYPTION_KEY ??= Buffer.from('test-encryption-key-not-a-secret').toString('base64');

/** The plain ingestion token tests send; only its SHA-256 is configured, as in production. */
export const TEST_INGEST_TOKEN = 'test-ingest-token-not-a-real-secret';
// Always overwritten (not ??=): the hash must match the token the tests send, even when
// CI or a shell already defines HAE_TOKEN_SHA256 for migrations.
process.env.HAE_TOKEN_SHA256 = createHash('sha256').update(TEST_INGEST_TOKEN).digest('hex');
