import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { configureSession } from './auth/session.setup';
import type { Env } from './config/env.validation';
import { buildOpenApiDocument } from './openapi';

/** HTTP setup shared by main.ts and the e2e tests, so both run the same app. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // Security headers (nosniff, frame protection, CSP...) and no X-Powered-By.
  app.use(helmet());
  // Only the web app's origin may call the API from a browser. A list (not a plain
  // string) makes cors compare each request's Origin and omit the header otherwise.
  // credentials: the browser may send the session cookie with cross-origin requests.
  app.enableCors({ origin: [config.get('FRONTEND_ORIGIN', { infer: true })], credentials: true });
  configureSession(app, {
    DATABASE_URL: config.get('DATABASE_URL', { infer: true }),
    PORT: config.get('PORT', { infer: true }),
    FRONTEND_ORIGIN: config.get('FRONTEND_ORIGIN', { infer: true }),
    SESSION_SECRET: config.get('SESSION_SECRET', { infer: true }),
  });
  SwaggerModule.setup('docs', app, buildOpenApiDocument(app));
}
