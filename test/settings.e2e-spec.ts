import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { UsersService } from '../src/users/users.service';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };
const DEFAULTS = { sleepGoalMin: 420, stepsGoal: 10000, weightLimitKg: null, alertWeeks: 3, theme: 'system' };

describe('User settings', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let agent: ReturnType<typeof request.agent>;

  const put = (body: object) => agent.put('/settings').set(WEB).send(body);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
    await dataSource.query('DELETE FROM user_sessions');
    await dataSource.query('DELETE FROM users');
    await app.get(UsersService).create(EMAIL, PASSWORD);
    agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.201' }).send({ email: EMAIL, password: PASSWORD });
  });

  beforeEach(async () => {
    await dataSource.query('DELETE FROM user_settings');
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 401 without a session', async () => {
    const server = app.getHttpServer();
    const responses = await Promise.all([request(server).get('/settings'), request(server).put('/settings').set(WEB).send({})]);
    expect(responses.map((r) => r.status)).toEqual([401, 401]);
  });

  it('answers the defaults before anything is saved', async () => {
    const res = await agent.get('/settings');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(DEFAULTS);
  });

  // The first save creates the row, so this also catches defaults that differ between code and table.
  it('changes only the fields in the body', async () => {
    const first = await put({ weightLimitKg: 80.5 });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ ...DEFAULTS, weightLimitKg: 80.5 });

    await put({ stepsGoal: 8000, sleepGoalMin: 450, theme: 'dark' });
    expect((await agent.get('/settings')).body).toEqual({ sleepGoalMin: 450, stepsGoal: 8000, weightLimitKg: 80.5, alertWeeks: 3, theme: 'dark' });
  });

  it('clears the weight limit with null', async () => {
    await put({ weightLimitKg: 80.5 });
    expect((await put({ weightLimitKg: null })).body.weightLimitKg).toBeNull();
    expect((await agent.get('/settings')).body.weightLimitKg).toBeNull();
  });

  it.each([2, 8])('saves %s weeks for the alert, and keeps them when another field changes', async (alertWeeks) => {
    const res = await put({ alertWeeks });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...DEFAULTS, alertWeeks });
    expect((await put({ stepsGoal: 8000 })).body.alertWeeks).toBe(alertWeeks);
    expect((await agent.get('/settings')).body.alertWeeks).toBe(alertWeeks);
  });

  it.each([
    { alertWeeks: 1 },
    { alertWeeks: 9 },
    { alertWeeks: 2.5 },
    { alertWeeks: '3' },
    { alertWeeks: null },
    { stepsGoal: 0 },
    { stepsGoal: 9000.5 },
    { stepsGoal: '9000' },
    { stepsGoal: null },
    { stepsGoal: 3_000_000_000 },
    { sleepGoalMin: 0 },
    { sleepGoalMin: 1441 },
    { weightLimitKg: 0 },
    { weightLimitKg: 0.001 },
    { weightLimitKg: 1000 },
    { weightLimitKg: '80' },
    { theme: 'blue' },
    { stepGoal: 9000 },
    [],
  ])('answers 422 INVALID_PAYLOAD for %j and saves nothing', async (body) => {
    const res = await put(body);
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('INVALID_PAYLOAD');
    expect(await dataSource.query('SELECT 1 FROM user_settings')).toHaveLength(0);
  });

  it('saves none of the fields when one is invalid', async () => {
    await put({ stepsGoal: 8000, theme: 'blue' });
    expect((await agent.get('/settings')).body).toEqual(DEFAULTS);
  });

  it('answers 403 FORBIDDEN_ORIGIN from another origin', async () => {
    const res = await agent.put('/settings').set({ Origin: 'https://evil.example' }).send({ stepsGoal: 1 });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('FORBIDDEN_ORIGIN');
  });
});
