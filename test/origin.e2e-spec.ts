import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { UsersService } from '../src/users/users.service';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const FRONTEND = 'http://localhost:5173'; // FRONTEND_ORIGIN in test/setup-env.ts
const FORBIDDEN = { error: 'FORBIDDEN_ORIGIN', message: 'Request origin not allowed' };

describe('Origin check and security headers', () => {
  let app: INestApplication;
  let clientNumber = 0;
  const newClient = () => ({ 'X-Forwarded-For': `192.0.2.${++clientNumber}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const dataSource = app.get(DataSource);
    await dataSource.query('DELETE FROM user_sessions');
    await dataSource.query('DELETE FROM users');
    await app.get(UsersService).create(EMAIL, PASSWORD);
  });

  afterAll(async () => {
    await app.close();
  });

  const signedIn = async () => {
    const agent = request.agent(app.getHttpServer());
    const login = await agent
      .post('/auth/login')
      .set(newClient())
      .set('Origin', FRONTEND)
      .send({ email: EMAIL, password: PASSWORD });
    expect(login.status).toBe(200);
    return agent;
  };

  it('POST /auth/login from the frontend origin works', async () => {
    await signedIn();
  });

  it('POST /auth/login from another origin answers 403 FORBIDDEN_ORIGIN', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .set(newClient())
      .set('Origin', 'https://evil.example.com')
      .send({ email: EMAIL, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body).toEqual(FORBIDDEN);
  });

  it('POST /auth/logout from another origin answers 403 and keeps the session', async () => {
    const agent = await signedIn();
    const res = await agent.post('/auth/logout').set('Origin', 'https://evil.example.com');
    expect(res.status).toBe(403);
    expect(res.body).toEqual(FORBIDDEN);
    expect((await agent.get('/auth/me')).status).toBe(200);
  });

  it('POST /auth/logout without Origin answers 403', async () => {
    const agent = await signedIn();
    const res = await agent.post('/auth/logout');
    expect(res.status).toBe(403);
  });

  it('GET requests are not checked', async () => {
    const agent = await signedIn();
    const res = await agent.get('/auth/me').set('Origin', 'https://evil.example.com');
    expect(res.status).toBe(200);
  });

  it('responses carry helmet headers', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
