import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import helmet from 'helmet';
import { configureSession } from './auth/session.setup';
import type { Env } from './config/env.validation';
import { buildOpenApiDocument } from './openapi';

/** HTTP setup shared by main.ts and the e2e tests, so both run the same app. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // Security headers (nosniff, frame protection, CSP...) and no X-Powered-By.
  app.use(helmet());
  // gzip/deflate the response when the client sends Accept-Encoding and the body is
  // over 1 KB (the default threshold); smaller bodies are not worth the CPU. It also
  // adds Vary: Accept-Encoding so caches keep the compressed and plain copies apart.
  app.use(compression());
  // Only the web app's origin may call the API from a browser. A list (not a plain
  // string) makes cors compare each request's Origin and omit the header otherwise.
  // credentials: the browser may send the session cookie with cross-origin requests.
  app.enableCors({ origin: [config.get('FRONTEND_ORIGIN', { infer: true })], credentials: true });
  configureSession(app, config.get('SESSION_SECRET', { infer: true }));
  SwaggerModule.setup('docs', app, buildOpenApiDocument(app));
}
