import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { UsersService } from '../src/users/users.service';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';

describe('Login limits and session edge cases', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
    await dataSource.query('DELETE FROM user_sessions');
    await dataSource.query('DELETE FROM users');
    await app.get(UsersService).create(EMAIL, PASSWORD);
  });

  afterAll(async () => {
    await app.close();
  });

  // Each test uses its own client address (the throttler reads X-Real-IP),
  // so the rate limit of one test does not leak into another.
  const from = (ip: string) => ({ 'X-Real-IP': ip, Origin: 'http://localhost:5173' });

  it('a cookie whose session row was deleted answers 401, not 500', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set(from('203.0.113.1')).send({ email: EMAIL, password: PASSWORD });
    await dataSource.query('DELETE FROM user_sessions');
    const me = await agent.get('/auth/me');
    expect(me.status).toBe(401);
    expect(me.body).toEqual({ error: 'UNAUTHENTICATED', message: 'Sign in to continue' });
  });

  it('a tampered cookie answers 401', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .set(from('203.0.113.2'))
      .send({ email: EMAIL, password: PASSWORD });
    const cookie = String(login.headers['set-cookie']).split(';')[0];
    const tampered = cookie.slice(0, -1) + (cookie.endsWith('A') ? 'B' : 'A');
    const me = await request(app.getHttpServer()).get('/auth/me').set('Cookie', tampered);
    expect(me.status).toBe(401);
  });

  it('answers 429 RATE_LIMITED on the sixth attempt in a minute', async () => {
    const attempt = () =>
      request(app.getHttpServer())
        .post('/auth/login')
        .set(from('203.0.113.3'))
        .send({ email: EMAIL, password: 'wrong horse battery' });
    for (let i = 0; i < 5; i++) {
      expect((await attempt()).status).toBe(401);
    }
    const sixth = await attempt();
    expect(sixth.status).toBe(429);
    expect(sixth.body).toEqual({ error: 'RATE_LIMITED', message: 'Too many attempts, try again in a minute' });
  });

  it('counts attempts per client, so another address can still log in', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .set(from('203.0.113.4'))
      .send({ email: EMAIL, password: PASSWORD });
    expect(res.status).toBe(200);
  });

  it('ignores a client-written X-Forwarded-For: only X-Real-IP counts', async () => {
    const attempt = (n: number) =>
      request(app.getHttpServer())
        .post('/auth/login')
        .set({ 'X-Real-IP': '203.0.113.5', 'X-Forwarded-For': `10.0.0.${n}`, Origin: 'http://localhost:5173' })
        .send({ email: EMAIL, password: 'wrong horse battery' });
    for (let n = 1; n <= 5; n++) {
      expect((await attempt(n)).status).toBe(401);
    }
    expect((await attempt(6)).status).toBe(429);
  });
});
