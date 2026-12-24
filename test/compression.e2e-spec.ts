import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './support/app';

// The OpenAPI document (GET /docs-json) is a public body of many KB;
// GET /health answers a few bytes, under the 1 KB threshold.
describe('Response compression', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('gzips a large body when the client accepts gzip', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json').set('Accept-Encoding', 'gzip');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.headers['vary']).toMatch(/Accept-Encoding/i);
    // supertest decompresses the body, so the JSON still reads as usual.
    expect(res.body).toHaveProperty('openapi');
  });

  it('prefers Brotli when the client accepts it, as browsers do', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json').set('Accept-Encoding', 'gzip, deflate, br');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBe('br');
    expect(res.body).toHaveProperty('openapi');
  });

  it('sends the body as is when the client does not accept any encoding', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json').set('Accept-Encoding', 'identity');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBeUndefined();
  });

  it('does not compress a body under the threshold', async () => {
    const res = await request(app.getHttpServer()).get('/health').set('Accept-Encoding', 'gzip');
    expect(res.status).toBe(200);
    expect(res.headers['content-encoding']).toBeUndefined();
  });
});
