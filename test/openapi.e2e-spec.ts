import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { OpenAPIObject } from '@nestjs/swagger';
import { AppModule } from '../src/app.module';
import { buildOpenApiDocument } from '../src/openapi';

describe('OpenAPI document', () => {
  let document: OpenAPIObject;

  beforeAll(async () => {
    const app = await NestFactory.create(AppModule, { preview: true, logger: false });
    document = buildOpenApiDocument(app);
    await app.close();
  });

  it('has the same version as package.json', () => {
    const manifest = readFileSync(join(__dirname, '..', 'package.json'), 'utf8');
    const { version } = JSON.parse(manifest) as { version: string };
    expect(document.info.version).toBe(version);
  });

  it('documents GET /health with its 200 and 503 responses', () => {
    const responses = document.paths['/health']?.get?.responses ?? {};
    expect(Object.keys(responses).sort()).toEqual(['200', '503']);
  });

  it('describes the healthy body as { status, db }', () => {
    const schema = document.components?.schemas?.['HealthOkDto'];
    expect(schema).toMatchObject({ required: expect.arrayContaining(['status', 'db']) });
  });
});
