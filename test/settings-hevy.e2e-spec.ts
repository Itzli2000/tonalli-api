import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { HevyClient } from '../src/hevy/hevy.client';
import { HevyUnauthorizedError, HevyUnavailableError } from '../src/hevy/hevy.errors';
import { UsersService } from '../src/users/users.service';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const GOOD_KEY = 'made-up-hevy-key-good-1234';
const BAD_KEY = 'made-up-hevy-key-bad-0000';
const DOWN_KEY = 'made-up-hevy-key-down-9999';
const WEB = { Origin: 'http://localhost:5173' };

/** Stands in for Hevy: accepts GOOD_KEY, rejects BAD_KEY, is down for DOWN_KEY. */
const fakeHevy = {
  forKey: (key: string) => ({
    userInfo: async () => {
      if (key === BAD_KEY) throw new HevyUnauthorizedError('/v1/user/info');
      if (key === DOWN_KEY) throw new HevyUnavailableError('/v1/user/info', 'status 503');
      return { id: 'hevy-user-1', username: 'made_up_lifter' };
    },
  }),
};

describe('Hevy key in settings', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let agent: ReturnType<typeof request.agent>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(HevyClient)
      .useValue(fakeHevy)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
    await dataSource.query('DELETE FROM user_sessions');
    await dataSource.query('DELETE FROM users');
    await app.get(UsersService).create(EMAIL, PASSWORD);
    agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.200' }).send({ email: EMAIL, password: PASSWORD });
  });

  beforeEach(async () => {
    await dataSource.query('DELETE FROM hevy_connections');
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers configured false when no key is saved', async () => {
    const res = await agent.get('/settings/hevy');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ configured: false, last4: null, hevyUsername: null });
  });

  it('saves a key Hevy accepts and answers its last 4 characters and the Hevy username', async () => {
    const put = await agent.put('/settings/hevy').set(WEB).send({ apiKey: GOOD_KEY });
    expect(put.status).toBe(200);
    expect(put.body).toEqual({ configured: true, last4: '1234', hevyUsername: 'made_up_lifter' });

    const get = await agent.get('/settings/hevy');
    expect(get.body).toEqual(put.body);
  });

  it('does not store the key in plain text', async () => {
    await agent.put('/settings/hevy').set(WEB).send({ apiKey: GOOD_KEY });
    const [row] = await dataSource.query('SELECT secret_ciphertext FROM hevy_connections');
    expect(Buffer.isBuffer(row.secret_ciphertext)).toBe(true);
    expect((row.secret_ciphertext as Buffer).toString('latin1')).not.toContain(GOOD_KEY);
  });

  it('replaces a saved key', async () => {
    await agent.put('/settings/hevy').set(WEB).send({ apiKey: 'made-up-hevy-key-old-5678' });
    await agent.put('/settings/hevy').set(WEB).send({ apiKey: GOOD_KEY });
    const rows = await dataSource.query('SELECT secret_last4 FROM hevy_connections');
    expect(rows).toEqual([{ secret_last4: '1234' }]);
  });

  it('answers 422 INVALID_HEVY_KEY when Hevy rejects the key, and saves nothing', async () => {
    const res = await agent.put('/settings/hevy').set(WEB).send({ apiKey: BAD_KEY });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('INVALID_HEVY_KEY');
    expect(await dataSource.query('SELECT 1 FROM hevy_connections')).toHaveLength(0);
  });

  it('answers 502 HEVY_UNAVAILABLE when Hevy is down', async () => {
    const res = await agent.put('/settings/hevy').set(WEB).send({ apiKey: DOWN_KEY });
    expect(res.status).toBe(502);
    expect(res.body.error).toBe('HEVY_UNAVAILABLE');
  });

  it('answers 422 INVALID_PAYLOAD when apiKey is missing or blank', async () => {
    for (const body of [{}, { apiKey: '   ' }, { apiKey: 42 }]) {
      const res = await agent.put('/settings/hevy').set(WEB).send(body);
      expect(res.status).toBe(422);
      expect(res.body.error).toBe('INVALID_PAYLOAD');
    }
  });

  it('removes the key', async () => {
    await agent.put('/settings/hevy').set(WEB).send({ apiKey: GOOD_KEY });
    const del = await agent.delete('/settings/hevy').set(WEB);
    expect(del.status).toBe(204);
    expect((await agent.get('/settings/hevy')).body.configured).toBe(false);
  });

  it('answers 401 on all three routes without a session', async () => {
    const server = app.getHttpServer();
    const responses = await Promise.all([
      request(server).get('/settings/hevy'),
      request(server).put('/settings/hevy').set(WEB).send({ apiKey: GOOD_KEY }),
      request(server).delete('/settings/hevy').set(WEB),
    ]);
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401]);
  });

  it('never returns the key in a response body', async () => {
    const put = await agent.put('/settings/hevy').set(WEB).send({ apiKey: GOOD_KEY });
    const get = await agent.get('/settings/hevy');
    expect(JSON.stringify([put.body, get.body])).not.toContain(GOOD_KEY);
  });
});
