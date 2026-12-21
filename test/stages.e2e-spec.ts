import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { type Response } from 'supertest';
import { DataSource, type QueryRunner } from 'typeorm';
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

  /**
   * Sends a request while another transaction holds what `hold` took. Commits it when the request
   * waits in the database, or answers without waiting.
   */
  const duringTransaction = async (hold: (tx: QueryRunner) => Promise<unknown>, send: () => Promise<Response>) => {
    const holder = dataSource.createQueryRunner();
    await holder.startTransaction();
    try {
      await hold(holder);
      let done = false;
      const sent = send().finally(() => (done = true));
      let waited = false;
      while (!done && !waited) {
        const rows: unknown[] = await dataSource.query('SELECT 1 FROM pg_locks WHERE NOT granted');
        waited = rows.length > 0;
      }
      await holder.commitTransaction();
      return { waited, res: await sent };
    } finally {
      await holder.release();
    }
  };
  const takeTheLock = (tx: QueryRunner) => tx.query(`SELECT pg_advisory_xact_lock(hashtext('stages:' || $1))`, [userId]);

  const post = async (body: object): Promise<Response> => agent.post('/stages').set(WEB).send({ kind: 'other', ...body });

  const patch = async (id: string, body: object): Promise<Response> => agent.patch(`/stages/${id}`).set(WEB).send(body);
  /** Name and dates of the stages of the user in the table, oldest first. */
  const saved = async (owner = userId): Promise<string[]> => {
    const rows: { text: string }[] = await dataSource.query(
      `SELECT concat_ws(' ', name, starts_on, coalesce(ends_on::text, 'open')) AS text FROM stages WHERE user_id = $1 ORDER BY starts_on`,
      [owner],
    );
    return rows.map((row) => row.text);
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
      request(server).post('/stages').set(WEB).send({ name: 'Etapa A', kind: 'other', startsOn: '2026-02-02' }),
      request(server).patch(`/stages/${randomUUID()}`).set(WEB).send({ name: 'Etapa A' }),
      request(server).delete(`/stages/${randomUUID()}`).set(WEB),
    ]);
    expect(responses.map((r) => r.status)).toEqual([401, 401, 401, 401]);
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

  describe('POST /stages', () => {
    it('saves the stage and answers it with 201', async () => {
      const body = { name: ' Etapa A ', kind: 'transition', startsOn: '2026-02-02', endsOn: '2026-04-26', note: 'Nota inventada' };
      const res = await post(body);
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ ...body, id: expect.any(String), name: 'Etapa A' });
      expect((await agent.get('/stages')).body).toEqual({ stages: [res.body] });
    });

    it('answers 422 INVALID_PAYLOAD for an invalid body and saves nothing', async () => {
      const res = await post({ name: 'Etapa A', startsOn: '2026-02-30' });
      expect(res.status).toBe(422);
      expect(res.body.error).toBe('INVALID_PAYLOAD');
      expect(await dataSource.query('SELECT 1 FROM stages')).toHaveLength(0);
    });

    it('saves one that starts the day after another ends', async () => {
      await insert('Etapa A', '2026-02-02', '2026-04-26');
      expect((await post({ name: 'Etapa B', startsOn: '2026-04-27' })).status).toBe(201);
    });

    it('answers 409 STAGE_OVERLAP for one that starts the day another ends, with the name only in `stage`', async () => {
      const id = await insert('Etapa A', '2026-02-02', '2026-04-26');
      const res = await post({ name: 'Etapa B', startsOn: '2026-04-26' });
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        error: 'STAGE_OVERLAP',
        message: 'The stage overlaps another one',
        stage: { id, name: 'Etapa A', startsOn: '2026-02-02', endsOn: '2026-04-26' },
      });
      expect(await dataSource.query('SELECT 1 FROM stages')).toHaveLength(1);
    });

    it('answers 409 for a second open stage', async () => {
      const id = await insert('Etapa A', '2026-02-02', null);
      const res = await post({ name: 'Etapa B', startsOn: '2026-05-04' });
      expect(res.status).toBe(409);
      expect(res.body.stage).toEqual({ id, name: 'Etapa A', startsOn: '2026-02-02', endsOn: null });
    });

    it('names the earliest stage that overlaps', async () => {
      await insert('Etapa C', '2026-05-04', null);
      const b = await insert('Etapa B', '2026-04-27', '2026-05-03');
      await insert('Etapa A', '2026-02-02', '2026-04-26');
      const res = await post({ name: 'Etapa D', startsOn: '2026-04-28' });
      expect(res.body.stage.id).toBe(b);
    });

    it('does not see an overlap with a stage of another user', async () => {
      await insert('Etapa ajena', '2026-01-01', null, otherUserId);
      expect((await post({ name: 'Etapa A', startsOn: '2026-02-02' })).status).toBe(201);
    });

    it('saves one of two that overlap and arrive at once, 20 times', async () => {
      for (let round = 0; round < 20; round++) {
        await dataSource.query('DELETE FROM stages');
        const responses = await Promise.all([
          post({ name: 'Etapa A', startsOn: '2026-02-02' }),
          post({ name: 'Etapa B', startsOn: '2026-05-04' }),
        ]);
        expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
      }
    });

    it('waits for the other writes of the user', async () => {
      const { waited, res } = await duringTransaction(takeTheLock, () => post({ name: 'Etapa A', startsOn: '2026-02-02' }));
      expect([waited, res.status]).toEqual([true, 201]);
    });

    // A path without the lock saves the other stage after the check: only the constraint sees it.
    it('answers the same 409 when the constraint is what finds the overlap', async () => {
      const insertOther = (tx: QueryRunner) =>
        tx.query(`INSERT INTO stages (user_id, name, kind, starts_on) VALUES ($1, 'Etapa A', 'other', '2026-02-02')`, [userId]);
      const { res } = await duringTransaction(insertOther, () => post({ name: 'Etapa B', startsOn: '2026-05-04' }));
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: 'STAGE_OVERLAP', stage: { name: 'Etapa A', startsOn: '2026-02-02', endsOn: null } });
    });

    it('answers 403 FORBIDDEN_ORIGIN from another origin and saves nothing', async () => {
      const res = await agent
        .post('/stages')
        .set({ Origin: 'https://evil.example' })
        .send({ name: 'Etapa A', kind: 'other', startsOn: '2026-02-02' });
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('FORBIDDEN_ORIGIN');
      expect(await dataSource.query('SELECT 1 FROM stages')).toHaveLength(0);
    });
  });

  describe('POST /stages with closeStageId', () => {
    it('closes that stage the day before and saves the new one', async () => {
      const id = await insert('Etapa A', '2026-02-02', null);
      const res = await post({ name: 'Etapa B', startsOn: '2026-05-04', closeStageId: id });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(String), name: 'Etapa B', kind: 'other', startsOn: '2026-05-04', endsOn: null, note: null,
      });
      expect(await saved()).toEqual(['Etapa A 2026-02-02 2026-05-03', 'Etapa B 2026-05-04 open']);
    });

    it('leaves the old stage open when the new one starts before it and overlaps a third', async () => {
      const a = await insert('Etapa A', '2026-02-02', '2026-04-26');
      const b = await insert('Etapa B', '2026-04-27', null);
      const res = await post({ name: 'Etapa C', startsOn: '2026-04-20', closeStageId: b });
      expect(res.status).toBe(409);
      expect(res.body.stage.id).toBe(a);
      expect(await saved()).toEqual(['Etapa A 2026-02-02 2026-04-26', 'Etapa B 2026-04-27 open']);
    });

    it('leaves the old stage open when saving the new one fails after closing it', async () => {
      const id = await insert('Etapa A', '2026-02-02', null);
      await dataSource.query(`ALTER TABLE stages ADD CONSTRAINT test_fails CHECK (name <> 'Etapa que falla')`);
      try {
        const res = await post({ name: 'Etapa que falla', startsOn: '2026-05-04', closeStageId: id });
        expect(res.status).toBe(500);
      } finally {
        await dataSource.query('ALTER TABLE stages DROP CONSTRAINT test_fails');
      }
      expect(await saved()).toEqual(['Etapa A 2026-02-02 open']);
    });

    it('does not move the end of a stage already closed: the overlap decides', async () => {
      const id = await insert('Etapa A', '2026-02-02', '2026-04-26');
      expect((await post({ name: 'Etapa B', startsOn: '2026-04-20', closeStageId: id })).status).toBe(409);
      expect((await post({ name: 'Etapa B', startsOn: '2026-05-04', closeStageId: id })).status).toBe(201);
      expect(await saved()).toEqual(['Etapa A 2026-02-02 2026-04-26', 'Etapa B 2026-05-04 open']);
    });

    it('does not close a stage that starts the same day', async () => {
      const id = await insert('Etapa A', '2026-05-04', null);
      const res = await post({ name: 'Etapa B', startsOn: '2026-05-04', closeStageId: id });
      expect(res.status).toBe(409);
      expect(res.body.stage).toEqual({ id, name: 'Etapa A', startsOn: '2026-05-04', endsOn: null });
    });

    it('answers 404 for a stage of another user, an unknown id and a malformed one, and saves nothing', async () => {
      const other = await insert('Etapa ajena', '2026-01-01', null, otherUserId);
      for (const closeStageId of [other, randomUUID(), 'not-an-id']) {
        const res = await post({ name: 'Etapa B', startsOn: '2026-05-04', closeStageId });
        expect(res.status).toBe(404);
        expect(res.body).toEqual({ error: 'NOT_FOUND', message: 'No such stage' });
      }
      expect(await saved()).toEqual([]);
      expect(await saved(otherUserId)).toEqual(['Etapa ajena 2026-01-01 open']);
    });
  });

  describe('PATCH /stages/:id', () => {
    it('changes only the fields sent and answers the stage', async () => {
      const full = { name: 'Etapa A', kind: 'transition', startsOn: '2026-02-02', endsOn: '2026-04-26', note: 'Nota inventada' };
      const { id } = (await post(full)).body;
      const res = await patch(id, { name: ' Etapa B ' });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ...full, id, name: 'Etapa B' });
      const cleared = await patch(id, { endsOn: null, note: null });
      expect(cleared.body).toEqual({ ...full, id, name: 'Etapa B', endsOn: null, note: null });
      const changed = { kind: 'deficit', startsOn: '2026-02-09', endsOn: '2026-05-03', note: 'Otra nota' };
      expect((await patch(id, changed)).body).toEqual({ ...changed, id, name: 'Etapa B' });
      expect((await agent.get('/stages')).body).toEqual({ stages: [{ ...changed, id, name: 'Etapa B' }] });
    });

    it.each([{ endsOn: '2026-02-01' }, { startsOn: '2026-04-27' }, { closeStageId: randomUUID() }])(
      'answers 422 for %j on a stage from 2026-02-02 to 2026-04-26, and changes nothing',
      async (body) => {
        const res = await patch(await insert('Etapa A', '2026-02-02', '2026-04-26'), body);
        expect(res.status).toBe(422);
        expect(res.body.error).toBe('INVALID_PAYLOAD');
        expect(await saved()).toEqual(['Etapa A 2026-02-02 2026-04-26']);
      },
    );

    it('a stage does not overlap itself', async () => {
      const id = await insert('Etapa A', '2026-02-02', '2026-04-26');
      expect((await patch(id, { startsOn: '2026-02-02', endsOn: '2026-04-26' })).status).toBe(200);
      expect((await patch(id, { startsOn: '2026-03-02', endsOn: null })).status).toBe(200);
      expect(await saved()).toEqual(['Etapa A 2026-03-02 open']);
    });

    it('answers 409 with the other stage when it moves over it, and changes nothing', async () => {
      const a = await insert('Etapa A', '2026-02-02', '2026-04-26');
      const b = await insert('Etapa B', '2026-04-27', null);
      const res = await patch(b, { startsOn: '2026-04-26' });
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('STAGE_OVERLAP');
      expect(res.body.stage).toEqual({ id: a, name: 'Etapa A', startsOn: '2026-02-02', endsOn: '2026-04-26' });
      expect(await saved()).toEqual(['Etapa A 2026-02-02 2026-04-26', 'Etapa B 2026-04-27 open']);
    });

    it('answers the same 409 when the constraint is what finds the overlap', async () => {
      const id = await insert('Etapa A', '2026-02-02', '2026-04-26');
      const insertOther = (tx: QueryRunner) =>
        tx.query(`INSERT INTO stages (user_id, name, kind, starts_on) VALUES ($1, 'Etapa B', 'other', '2026-04-27')`, [userId]);
      const { res } = await duringTransaction(insertOther, () => patch(id, { endsOn: null }));
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ error: 'STAGE_OVERLAP', stage: { name: 'Etapa B', startsOn: '2026-04-27', endsOn: null } });
    });

    it('waits for the other writes of the user', async () => {
      const id = await insert('Etapa A', '2026-02-02', null);
      const { waited, res } = await duringTransaction(takeTheLock, () => patch(id, { name: 'Etapa B' }));
      expect([waited, res.status]).toEqual([true, 200]);
    });

    it('answers the same 404 for a stage of another user, an unknown id and a malformed one', async () => {
      const other = await insert('Etapa ajena', '2026-01-01', null, otherUserId);
      for (const id of [other, randomUUID(), 'not-an-id']) {
        const res = await patch(id, { name: 'Etapa B' });
        expect(res.status).toBe(404);
        expect(res.body).toEqual({ error: 'NOT_FOUND', message: 'No such stage' });
      }
      expect(await saved(otherUserId)).toEqual(['Etapa ajena 2026-01-01 open']);
    });

    it('answers 403 FORBIDDEN_ORIGIN from another origin and changes nothing', async () => {
      const id = await insert('Etapa A', '2026-02-02', null);
      const res = await agent.patch(`/stages/${id}`).set({ Origin: 'https://evil.example' }).send({ name: 'Etapa B' });
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('FORBIDDEN_ORIGIN');
      expect(await saved()).toEqual(['Etapa A 2026-02-02 open']);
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
      const { waited, res } = await duringTransaction(takeTheLock, async () => agent.delete(`/stages/${id}`).set(WEB));
      expect([waited, res.status]).toEqual([true, 204]);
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
