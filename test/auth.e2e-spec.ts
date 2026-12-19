import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { UsersService } from '../src/users/users.service';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const INVALID = { error: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' };

// Login is rate limited per client address (trust proxy reads X-Forwarded-For).
// A different address per request keeps these tests from tripping the limit.
let clientNumber = 0;
// Requests that change data must come from the web app's origin (OriginGuard).
const newClient = () => ({
  'X-Forwarded-For': `198.51.100.${++clientNumber}`,
  Origin: 'http://localhost:5173',
});

describe('Login, logout and sessions', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  const sessionRows = async () =>
    Number((await dataSource.query('SELECT count(*) AS n FROM user_sessions'))[0].n);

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

  it('logs in and reads /auth/me with the cookie', async () => {
    const agent = request.agent(app.getHttpServer());
    const login = await agent.post('/auth/login').set(newClient()).send({ email: EMAIL, password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body).toMatchObject({ email: EMAIL });

    const me = await agent.get('/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toEqual({ id: login.body.id, email: EMAIL });
  });

  it('answers the same 401 for an unknown email and a wrong password', async () => {
    const unknown = await request(app.getHttpServer())
      .post('/auth/login')
      .set(newClient())
      .send({ email: 'nobody@example.com', password: PASSWORD });
    const wrong = await request(app.getHttpServer())
      .post('/auth/login')
      .set(newClient())
      .send({ email: EMAIL, password: 'wrong horse battery' });
    expect([unknown.status, wrong.status]).toEqual([401, 401]);
    expect(unknown.body).toEqual(INVALID);
    expect(wrong.body).toEqual(INVALID);
  });

  it('answers INVALID_CREDENTIALS when fields are missing', async () => {
    const res = await request(app.getHttpServer()).post('/auth/login').set(newClient()).send({});
    expect(res.status).toBe(401);
    expect(res.body).toEqual(INVALID);
  });

  it('logout deletes the session row and /auth/me answers 401', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set(newClient()).send({ email: EMAIL, password: PASSWORD });
    const before = await sessionRows();

    const logout = await agent.post('/auth/logout').set('Origin', 'http://localhost:5173');
    expect(logout.status).toBe(204);
    expect(await sessionRows()).toBe(before - 1);

    const me = await agent.get('/auth/me');
    expect(me.status).toBe(401);
  });

  it('sets a Secure, HttpOnly, SameSite=Lax cookie behind an HTTPS proxy', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .set(newClient())
      .set('X-Forwarded-Proto', 'https')
      .send({ email: EMAIL, password: PASSWORD });
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain('tonalli.sid=');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
  });
});
