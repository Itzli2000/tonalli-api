import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { StagesRepository } from '../src/stages/stages.repository';
import { UsersService } from '../src/users/users.service';

const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };

describe('Stages', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let agent: ReturnType<typeof request.agent>;
  let userId: string;
  let otherUserId: string;

  /** Saves a stage straight in the table, around the repository. */
  const insert = async (name: string, startsOn: string, endsOn: string | null, owner = userId): Promise<string> => {
    const [row] = await dataSource.query(
      `INSERT INTO stages (user_id, name, kind, starts_on, ends_on) VALUES ($1, $2, 'other', $3, $4) RETURNING id`,
      [owner, name, startsOn, endsOn],
    );
    return row.id;
  };

  /** Runs a request while another transaction has the lock of the user's stages, and says if it waited. */
  const waitsForTheLock = async (send: () => Promise<unknown>): Promise<boolean> => {
    const holder = dataSource.createQueryRunner();
    await holder.startTransaction();
    try {
      await holder.query(`SELECT pg_advisory_xact_lock(hashtext('stages:' || $1))`, [userId]);
      let done = false;
      const sent = send().finally(() => (done = true));
      let waiting = false;
      while (!done && !waiting) {
        const rows: unknown[] = await dataSource.query(`SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted`);
        waiting = rows.length > 0;
      }
      await holder.commitTransaction();
      await sent;
      return waiting;
    } finally {
      await holder.release();
    }
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
    await dataSource.query('DELETE FROM user_sessions');
    await dataSource.query('DELETE FROM users');
    userId = (await app.get(UsersService).create('user@example.com', PASSWORD)).id;
    otherUserId = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    agent = request.agent(app.getHttpServer());
    await agent
      .post('/auth/login')
      .set({ ...WEB, 'X-Real-IP': '198.51.100.202' })
      .send({ email: 'user@example.com', password: PASSWORD });
  });

  beforeEach(async () => {
    await dataSource.query('DELETE FROM stages');
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 401 without a session', async () => {
    const server = app.getHttpServer();
    const responses = await Promise.all([
      request(server).get('/stages'),
      request(server).delete(`/stages/${randomUUID()}`).set(WEB),
    ]);
    expect(responses.map((r) => r.status)).toEqual([401, 401]);
  });

  describe('the table', () => {
    it('rejects two stages that share a day, also around the repository', async () => {
      await insert('Etapa A', '2026-02-02', '2026-04-26');
      await expect(insert('Etapa B', '2026-04-26', null)).rejects.toMatchObject({ code: '23P01' });
    });

    it('takes one that ends on the 26th, one that starts on the 27th, and the same days for another user', async () => {
      await insert('Etapa A', '2026-02-02', '2026-04-26');
      await insert('Etapa B', '2026-04-27', null);
      await insert('Etapa C', '2026-02-02', null, otherUserId);
      expect(await dataSource.query('SELECT 1 FROM stages')).toHaveLength(3);
    });
  });

  describe('GET /stages', () => {
    it('answers an empty list without any', async () => {
      const res = await agent.get('/stages');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ stages: [] });
    });

    it('answers the stages of the user, newest first', async () => {
      const a = await insert('Etapa A', '2026-02-02', '2026-04-26');
      const c = await insert('Etapa C', '2026-05-04', null);
      const b = await insert('Etapa B', '2026-04-27', '2026-05-03');
      await insert('Etapa ajena', '2026-01-01', null, otherUserId);
      await dataSource.query(`UPDATE stages SET note = 'Nota inventada' WHERE id = $1`, [b]);
      expect((await agent.get('/stages')).body).toEqual({
        stages: [
          { id: c, name: 'Etapa C', kind: 'other', startsOn: '2026-05-04', endsOn: null, note: null },
          { id: b, name: 'Etapa B', kind: 'other', startsOn: '2026-04-27', endsOn: '2026-05-03', note: 'Nota inventada' },
          { id: a, name: 'Etapa A', kind: 'other', startsOn: '2026-02-02', endsOn: '2026-04-26', note: null },
        ],
      });
    });
  });

  describe('DELETE /stages/:id', () => {
    it('deletes only that stage', async () => {
      const a = await insert('Etapa A', '2026-02-02', '2026-04-26');
      const b = await insert('Etapa B', '2026-04-27', null);
      expect((await agent.delete(`/stages/${a}`).set(WEB)).status).toBe(204);
      expect(await dataSource.query('SELECT id FROM stages')).toEqual([{ id: b }]);
    });

    it('answers the same 404 for a stage of another user, an unknown id and a malformed one', async () => {
      const other = await insert('Etapa ajena', '2026-01-01', null, otherUserId);
      for (const id of [other, randomUUID(), 'not-an-id']) {
        const res = await agent.delete(`/stages/${id}`).set(WEB);
        expect(res.status).toBe(404);
        expect(res.body).toEqual({ error: 'NOT_FOUND', message: 'No such stage' });
      }
      expect(await dataSource.query('SELECT 1 FROM stages')).toHaveLength(1);
    });

    it('answers 403 FORBIDDEN_ORIGIN from another origin and deletes nothing', async () => {
      const id = await insert('Etapa A', '2026-02-02', null);
      const res = await agent.delete(`/stages/${id}`).set({ Origin: 'https://evil.example' });
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('FORBIDDEN_ORIGIN');
      expect(await dataSource.query('SELECT 1 FROM stages')).toHaveLength(1);
    });

    it('waits for the other writes of the user', async () => {
      const id = await insert('Etapa A', '2026-02-02', null);
      expect(await waitsForTheLock(async () => agent.delete(`/stages/${id}`).set(WEB))).toBe(true);
    });
  });

  it('find() answers a stage of the user, and null for any other id', async () => {
    const stages = app.get(StagesRepository);
    const mine = await insert('Etapa A', '2026-02-02', null);
    const other = await insert('Etapa ajena', '2026-01-01', null, otherUserId);
    expect(await stages.find(userId, mine)).toEqual({
      id: mine, name: 'Etapa A', kind: 'other', startsOn: '2026-02-02', endsOn: null, note: null,
    });
    for (const id of [other, randomUUID(), 'not-an-id']) expect(await stages.find(userId, id)).toBeNull();
  });
});
