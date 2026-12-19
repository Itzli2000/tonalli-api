import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import connectPgSimple from 'connect-pg-simple';
import session from 'express-session';
import passport from 'passport';
import type { Pool } from 'pg';
import { DataSource } from 'typeorm';
import type { Env } from '../config/env.validation';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/** Sessions stored in Postgres (user_sessions), with a first-party cookie. */
export function configureSession(app: INestApplication, env: Env): void {
  // Railway terminates HTTPS and forwards plain HTTP. Trusting its proxy makes
  // req.secure reflect X-Forwarded-Proto, so the cookie can be Secure.
  (app as NestExpressApplication).set('trust proxy', 1);

  const pool = (app.get(DataSource).driver as unknown as { master: Pool }).master;
  const PgStore = connectPgSimple(session);

  app.use(
    session({
      name: 'tonalli.sid',
      secret: env.SESSION_SECRET,
      store: new PgStore({ pool, tableName: 'user_sessions', createTableIfMissing: false }),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        // Secure whenever the request arrived over HTTPS (production behind Railway);
        // plain http://localhost in development still works.
        secure: 'auto',
        maxAge: THIRTY_DAYS_MS,
      },
    }),
  );
  app.use(passport.initialize());
  app.use(passport.session());
}
