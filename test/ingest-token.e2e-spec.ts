import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { UsersService } from '../src/users/users.service';
import { TEST_INGEST_TOKEN } from './setup-env';

const URL = '/ingest/health-auto-export';
const INVALID = { error: 'INVALID_INGEST_TOKEN', message: 'Missing or invalid ingestion token' };

describe('Health Auto Export ingestion token', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    // Same as main.ts: body parsing lives in AppModule, with a limit per route.
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
    // Ingestion writes for the only user (M5 plan).
    const db = app.get(DataSource);
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    await app.get(UsersService).create('user@example.com', 'correct horse battery');
  });

  afterAll(async () => {
    await app.close();
  });

  const send = () => request(app.getHttpServer()).post(URL);

  it('accepts the right token', async () => {
    const res = await send().set('Authorization', `Bearer ${TEST_INGEST_TOKEN}`).send({ data: { metrics: [] } });
    expect(res.status).toBe(200);
  });

  it('answers 401 without a token', async () => {
    const res = await send().send({ data: {} });
    expect(res.status).toBe(401);
    expect(res.body).toEqual(INVALID);
  });

  it('answers 401 for a wrong token of a different length', async () => {
    const res = await send().set('Authorization', 'Bearer x').send({ data: {} });
    expect(res.status).toBe(401);
    expect(res.body).toEqual(INVALID);
  });

  it('does not need a session or an Origin header', async () => {
    const res = await send().set('Authorization', `Bearer ${TEST_INGEST_TOKEN}`).send({ data: {} });
    expect(res.status).toBe(200);
  });

  it('accepts a body over 100 KB and answers 413 PAYLOAD_TOO_LARGE over 5 MB', async () => {
    const body = (size: number) => JSON.stringify({ data: { metrics: [], filler: 'x'.repeat(size) } });
    const ok = await send()
      .set('Authorization', `Bearer ${TEST_INGEST_TOKEN}`)
      .set('Content-Type', 'application/json')
      .send(body(1_000_000));
    expect(ok.status).toBe(200);

    const tooBig = await send()
      .set('Authorization', `Bearer ${TEST_INGEST_TOKEN}`)
      .set('Content-Type', 'application/json')
      .send(body(6_000_000));
    expect(tooBig.status).toBe(413);
    expect(tooBig.body).toEqual({ error: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' });
  });

  it('keeps the 100 KB limit on other routes', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'user@example.com', password: 'x'.repeat(200_000) }));
    expect(res.status).toBe(413);
  });

  it('answers 422 INVALID_PAYLOAD for malformed JSON', async () => {
    const res = await send()
      .set('Authorization', `Bearer ${TEST_INGEST_TOKEN}`)
      .set('Content-Type', 'application/json')
      .send('{ not json');
    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: 'INVALID_PAYLOAD', message: 'Request body is not valid JSON' });
  });
});
