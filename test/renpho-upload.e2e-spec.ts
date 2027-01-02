import { INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RenphoRepository } from '../src/renpho/renpho.repository';
import { UsersService } from '../src/users/users.service';
import { renphoCsv, renphoRow } from './fixtures/renpho-csv';
import { createTestApp, deleteUsers, loginAs } from './support/app';

const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };

// A morning weigh-in (with a repeated row), an evening one, one late at night (the next day in UTC) and a bad row.
const morning = renphoRow();
const evening = renphoRow({ time: '21:00:00', muscle_mass_kg: '51' });
const lateNight = renphoRow({ date: '2026.03.11', time: '23:30:00' });
const FIRST = renphoCsv([morning, morning, evening, lateNight, renphoRow({ date: 'not a date' })]);
const NO_DATE = renphoCsv([morning], { omit: ['date'] });

describe('POST /renpho/csv', () => {
  let app: INestApplication;
  let db: DataSource;
  let userId: string;
  let otherUserId: string;
  let agent: ReturnType<typeof request.agent>;
  let other: ReturnType<typeof request.agent>;

  const upload = (file: string | Buffer, who = agent) =>
    who.post('/renpho/csv').set(WEB).attach('file', Buffer.from(file), 'export.csv');
  const weighIns = async (owner = userId): Promise<number> =>
    Number((await db.query('SELECT count(DISTINCT measured_at) FROM renpho_measurements WHERE user_id = $1', [owner]))[0].count);
  const raws = () =>
    db.query('SELECT source, kind, body_text, processed_at, error FROM raw_payloads WHERE user_id = $1 ORDER BY received_at', [userId]);
  const status = async () =>
    (await db.query(`SELECT last_data_at, last_error, last_error_at FROM source_status WHERE user_id = $1 AND source = 'renpho'`, [userId]))[0];
  const days = () =>
    db.query(
      `SELECT day::text, muscle_mass_kg, fat_mass_kg, visceral_fat FROM daily_summary
        WHERE user_id = $1 AND day BETWEEN '2026-03-10' AND '2026-03-12' ORDER BY day`,
      [userId],
    );

  const login = (email: string, ip: string) => loginAs(app, { email, password: PASSWORD, ip });

  beforeAll(async () => {
    app = await createTestApp({ bodyParser: false });
    db = app.get(DataSource);
    await deleteUsers(db);
    userId = (await app.get(UsersService).create('user@example.com', PASSWORD)).id;
    otherUserId = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    agent = await login('user@example.com', '198.51.100.210');
    other = await login('other@example.com', '198.51.100.211');
  });

  beforeEach(async () => {
    for (const table of ['renpho_measurements', 'raw_payloads', 'source_status', 'daily_summary', 'body_measurements']) {
      await db.query(`DELETE FROM ${table}`);
    }
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('stores the file and its weigh-ins, and answers counts of weigh-ins and local days', async () => {
    await db.query(
      `INSERT INTO body_measurements (user_id, metric, measured_at, local_day, value, source_name)
       VALUES ($1, 'weight_kg', '2026-03-10T13:00:00Z', '2026-03-10', 70, 'test'),
              ($1, 'body_fat_pct', '2026-03-10T13:00:00Z', '2026-03-10', 20, 'test')`,
      [userId],
    );
    const res = await upload(FIRST);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      rowsRead: 5, rowsSkipped: 1, stored: 3, duplicate: 1, from: '2026-03-10', to: '2026-03-11', duplicateFile: false,
    });
    const values = await db.query(
      `SELECT metric, value FROM renpho_measurements WHERE user_id = $1 AND measured_at = '2026-03-10T13:30:00Z' ORDER BY metric`,
      [userId],
    );
    expect(values).toEqual([
      { metric: 'bmr_kcal', value: '1600.00' },
      { metric: 'body_fat_pct', value: '20.10' },
      { metric: 'body_water_pct', value: '55.50' },
      { metric: 'bone_mass_kg', value: '2.90' },
      { metric: 'lean_mass_kg', value: '56.30' },
      { metric: 'metabolic_age', value: '30.00' },
      { metric: 'muscle_mass_kg', value: '50.20' },
      { metric: 'protein_pct', value: '17.30' },
      { metric: 'visceral_fat', value: '8.00' },
      { metric: 'weight_kg', value: '70.50' },
    ]);
    // Rule 1: the 23:30 weigh-in is after noon on its own day and does not leak into the next one.
    expect(await days()).toEqual([
      { day: '2026-03-10', muscle_mass_kg: '50.20', fat_mass_kg: '14.00', visceral_fat: '8.0' },
      { day: '2026-03-11', muscle_mass_kg: null, fat_mass_kg: null, visceral_fat: null },
      { day: '2026-03-12', muscle_mass_kg: null, fat_mass_kg: null, visceral_fat: null },
    ]);
    const [raw] = await raws();
    expect(raw).toMatchObject({ source: 'renpho_csv', kind: 'csv', body_text: FIRST, error: null });
    expect(raw.processed_at).not.toBeNull();
    expect(await status()).toMatchObject({ last_data_at: expect.any(Date), last_error: null });
  });

  it('a day only in the file has its weight, body fat, lean and fat mass', async () => {
    await upload(renphoCsv([morning, evening]));
    const [day] = await db.query(
      `SELECT weight_kg, body_fat_pct, lean_mass_kg, fat_mass_kg FROM daily_summary WHERE user_id = $1 AND day = '2026-03-10'`,
      [userId],
    );
    expect(day).toEqual({ weight_kg: '70.50', body_fat_pct: '20.1', lean_mass_kg: '56.30', fat_mass_kg: '14.17' });
  });

  it('accepts a file without weight, body fat and lean mass', async () => {
    const res = await upload(renphoCsv([morning], { omit: ['weight_kg', 'body_fat_pct', 'lean_mass_kg'] }));

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ rowsRead: 1, rowsSkipped: 0, stored: 1 });
    expect((await days())[0]).toMatchObject({ muscle_mass_kg: '50.20', fat_mass_kg: null });
  });

  it('a row from 1970 is not stored, and the daily table does not start before the good one', async () => {
    const res = await upload(renphoCsv([renphoRow({ date: '1970.01.01' }), morning]));

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ rowsRead: 2, rowsSkipped: 1, stored: 1, duplicate: 0, from: '2026-03-10', to: '2026-03-10' });
    expect(await weighIns()).toBe(1);
    const [{ first }] = await db.query('SELECT min(day)::text AS first FROM daily_summary WHERE user_id = $1', [userId]);
    expect(first).toBe('2026-03-10');
  });

  it('the same file again is not read, and does not move the date of the last data', async () => {
    await upload(FIRST);
    await db.query(`UPDATE source_status SET last_data_at = '2026-01-01T00:00:00Z', last_error = 'INVALID_PAYLOAD'`);
    const res = await upload(FIRST);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ rowsRead: 0, rowsSkipped: 0, stored: 0, duplicate: 0, from: null, to: null, duplicateFile: true });
    expect(await weighIns()).toBe(3);
    expect(await raws()).toHaveLength(1);
    expect(await status()).toMatchObject({ last_data_at: new Date('2026-01-01T00:00:00Z'), last_error: null });
  });

  it('a good file uploaded again after a wrong one takes the scale out of its error, and only that', async () => {
    const scale = async (who = agent) =>
      (await who.get('/sources')).body.find((source: { source: string }) => source.source === 'renpho');
    await upload(FIRST);
    const first = await scale();
    await upload(NO_DATE);
    await upload(NO_DATE, other);
    await db.query(
      `INSERT INTO source_status (user_id, source, last_error, last_error_at) VALUES ($1, 'health', 'INTERNAL', now())`,
      [userId],
    );
    const failed = await scale();
    expect(failed).toMatchObject({ state: 'error', lastErrorAt: expect.any(String) });

    const res = await upload(FIRST);

    expect(res.body).toMatchObject({ duplicateFile: true });
    // As after a new good file, the time of the error stays.
    expect(await scale()).toMatchObject({ state: 'ok', lastDataAt: first.lastDataAt, lastErrorAt: failed.lastErrorAt });
    expect(await scale(other)).toMatchObject({ state: 'error' });
    const [health] = await db.query(`SELECT last_error FROM source_status WHERE user_id = $1 AND source = 'health'`, [userId]);
    expect(health.last_error).toBe('INTERNAL');
  });

  it('a newer file that overlaps counts the known weigh-ins apart and takes their new values', async () => {
    await upload(FIRST);
    const res = await upload(
      renphoCsv([renphoRow({ muscle_mass_kg: '50.4' }), evening, renphoRow({ date: '2026.03.12' })]),
    );

    expect(res.body).toMatchObject({ stored: 1, duplicate: 2, from: '2026-03-10', to: '2026-03-12' });
    expect(await weighIns()).toBe(4);
    expect((await days())[0].muscle_mass_kg).toBe('50.40');
  });

  it('a file without a required header is 422 with its name, keeps the raw row with its error, and marks the source', async () => {
    const res = await upload(NO_DATE);

    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: 'INVALID_PAYLOAD', message: expect.any(String), details: ['Fecha'] });
    expect(await weighIns()).toBe(0);
    const [raw] = await raws();
    expect(raw).toMatchObject({ body_text: NO_DATE, processed_at: null, error: expect.stringContaining('Fecha') });
    expect(await status()).toMatchObject({ last_error: 'INVALID_PAYLOAD', last_error_at: expect.any(Date), last_data_at: null });

    // The same failed file is read again (D13); it is not "already uploaded".
    const again = await upload(NO_DATE);
    expect(again.status).toBe(422);
    expect(await raws()).toHaveLength(1);

    const fixed = await upload(renphoCsv([morning]));
    expect(fixed.body).toMatchObject({ stored: 1, duplicateFile: false });
    expect(await status()).toMatchObject({ last_error: null, last_data_at: expect.any(Date) });
  });

  it('a failure while storing rolls the rows back, and the same file is processed the next time', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const repository = app.get(RenphoRepository);
    const upsert = repository.upsert.bind(repository);
    jest.spyOn(repository, 'upsert').mockImplementationOnce(async (...args) => {
      await upsert(...args);
      throw new Error('boom');
    });

    const failed = await upload(FIRST);
    expect(failed.status).toBe(500);
    expect(await weighIns()).toBe(0);
    expect((await raws())[0]).toMatchObject({ processed_at: null, error: 'boom' });
    expect(await status()).toMatchObject({ last_error: 'INTERNAL' });

    const retried = await upload(FIRST);
    expect(retried.body).toMatchObject({ stored: 3, duplicateFile: false });
    expect((await raws())[0]).toMatchObject({ error: null });
  });

  it.each([
    ['a header and no rows', renphoCsv([])],
    ['only rows that are skipped', renphoCsv([renphoRow({ date: 'not a date' })])],
  ])('%s: 422 without details, the raw row keeps its error, and the file is read again', async (_, file) => {
    const res = await upload(file);

    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: 'INVALID_PAYLOAD', message: expect.any(String) });
    expect(await weighIns()).toBe(0);
    expect((await raws())[0]).toMatchObject({ body_text: file, processed_at: null, error: expect.any(String) });
    expect(await status()).toMatchObject({ last_error: 'INVALID_PAYLOAD', last_data_at: null });
    expect((await upload(file)).status).toBe(422);
    expect(await raws()).toHaveLength(1);
  });

  it('when the failure cannot be recorded, the original error is the one reported', async () => {
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(app.get(RenphoRepository), 'upsert').mockRejectedValueOnce(new Error('boom'));
    const query = db.query.bind(db);
    jest.spyOn(db, 'query').mockImplementation((sql, ...rest) => {
      if (sql.startsWith('UPDATE raw_payloads SET error')) return Promise.reject(new Error('database down'));
      return query(sql, ...rest);
    });

    const res = await upload(FIRST);

    expect(res.status).toBe(500);
    const lines = logged.mock.calls.map((call) => call.join(' ')).join('\n');
    expect(lines).toContain('boom');
    expect(lines).toContain('renpho csv: could not record the failure');
    expect(lines).not.toContain('database down');
  });

  it.each([
    ['bytes that are not UTF-8', Buffer.concat([Buffer.from(FIRST), Buffer.from([0xff, 0xd8])])],
    ['a NUL character', Buffer.from(`${FIRST}\0`)],
  ])('%s: 422, nothing stored, the source marked', async (_, file) => {
    const res = await upload(file);

    expect(res.status).toBe(422);
    expect(res.body).toEqual({ error: 'INVALID_PAYLOAD', message: expect.any(String) });
    expect(await raws()).toHaveLength(0);
    expect(await weighIns()).toBe(0);
    expect(await status()).toMatchObject({ last_error: 'INVALID_PAYLOAD' });
  });

  it('a file over 2 MB is 413 and a request without a file is 422, with nothing stored', async () => {
    const large = await upload(Buffer.alloc(2 * 1024 * 1024 + 1, 'a'));
    expect(large.status).toBe(413);
    expect(large.body.error).toBe('PAYLOAD_TOO_LARGE');
    const empty = await agent.post('/renpho/csv').set(WEB);
    expect(empty.status).toBe(422);
    expect(empty.body.error).toBe('INVALID_PAYLOAD');
    expect(await raws()).toHaveLength(0);
  });

  it('needs a session and the web origin', async () => {
    const anonymous = await upload(FIRST, request.agent(app.getHttpServer()));
    expect(anonymous.status).toBe(401);
    const foreign = await agent.post('/renpho/csv').set({ Origin: 'https://evil.example' }).attach('file', Buffer.from(FIRST), 'a.csv');
    expect(foreign.status).toBe(403);
    expect(await raws()).toHaveLength(0);
  });

  it('keeps each user apart: the same file and weigh-ins are new for another one', async () => {
    await upload(FIRST);
    const res = await upload(FIRST, other);

    expect(res.body).toMatchObject({ stored: 3, duplicate: 1, duplicateFile: false });
    expect(await weighIns()).toBe(3);
    expect(await weighIns(otherUserId)).toBe(3);
  });

  it('logs counts only', async () => {
    const log = jest.spyOn(Logger.prototype, 'log');
    const warn = jest.spyOn(Logger.prototype, 'warn');
    await upload(FIRST);
    await upload(NO_DATE);

    const lines = [...log.mock.calls, ...warn.mock.calls].map((call) => String(call[0]));
    expect(lines).toContain('renpho csv: 5 rows, 1 skipped, 3 stored, 1 duplicate');
    // The raw id is a UUID, whose digits could look like anything.
    const text = lines.join('\n').replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'ID');
    expect(text).not.toMatch(/50\.2|\d{4}[.-]\d{2}[.-]\d{2}|export\.csv/);
  });
});
