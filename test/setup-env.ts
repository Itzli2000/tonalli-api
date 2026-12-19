// Test values: they point to the Postgres in docker-compose.yml.
process.env.DATABASE_URL ??= 'postgres://tonalli:tonalli@localhost:5433/tonalli';
process.env.FRONTEND_ORIGIN ??= 'http://localhost:5173';
process.env.SESSION_SECRET ??= 'a-test-session-secret-that-is-long-enough';
