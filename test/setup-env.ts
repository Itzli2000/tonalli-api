// Valores para las pruebas: apuntan al Postgres de docker-compose.yml.
process.env.DATABASE_URL ??= 'postgres://tonalli:tonalli@localhost:5433/tonalli';
process.env.FRONTEND_ORIGIN ??= 'http://localhost:5173';
