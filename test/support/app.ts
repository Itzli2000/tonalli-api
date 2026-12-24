import type { INestApplication, NestApplicationOptions } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';

/** The whole app with configureApp(), started and with nothing replaced. main.ts passes `bodyParser: false`. The spec closes it. */
export async function createTestApp(options?: NestApplicationOptions): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication(options);
  configureApp(app);
  await app.init();
  return app;
}

/** Deletes every session and user; the rows that hang from a user go with it. */
export async function deleteUsers(db: DataSource): Promise<void> {
  await db.query('DELETE FROM user_sessions');
  await db.query('DELETE FROM users');
}

/**
 * An agent that keeps the session cookie of this user. Login allows 5 attempts per minute per client,
 * so each spec gives its own `ip`.
 */
export async function loginAs(app: INestApplication, { email, password, ip }: { email: string; password: string; ip: string }) {
  const agent = request.agent(app.getHttpServer());
  await agent.post('/auth/login').set({ Origin: 'http://localhost:5173', 'X-Real-IP': ip }).send({ email, password }).expect(200);
  return agent;
}
