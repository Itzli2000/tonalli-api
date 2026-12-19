import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule } from '@nestjs/swagger';
import type { Env } from './config/env.validation';
import { buildOpenApiDocument } from './openapi';

/** HTTP setup shared by main.ts and the e2e tests, so both run the same app. */
export function configureApp(app: INestApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // Only the web app's origin may call the API from a browser. A list (not a plain
  // string) makes cors compare each request's Origin and omit the header otherwise.
  app.enableCors({ origin: [config.get('FRONTEND_ORIGIN', { infer: true })] });
  SwaggerModule.setup('docs', app, buildOpenApiDocument(app));
}
