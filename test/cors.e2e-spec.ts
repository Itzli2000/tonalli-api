import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './support/app';

// FRONTEND_ORIGIN is http://localhost:5173 in tests (test/setup-env.ts).
describe('CORS', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows the frontend origin', async () => {
    const res = await request(app.getHttpServer()).get('/health').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('does not allow other origins', async () => {
    const res = await request(app.getHttpServer()).get('/health').set('Origin', 'https://evil.example.com');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers the browser preflight only for the frontend origin', async () => {
    const ok = await request(app.getHttpServer())
      .options('/health')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET');
    expect(ok.status).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
});
