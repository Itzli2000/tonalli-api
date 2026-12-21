import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { addDays } from '../src/common/local-day';
import { BodyService } from '../src/reports/body.service';
import { DEFAULT_PERIOD } from '../src/reports/period-query';
import { HomeService } from '../src/reports/home.service';
import type { PeriodQuery } from '../src/rules/period';
import { UserSettingsRepository } from '../src/settings/user-settings.repository';
import { UsersService } from '../src/users/users.service';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };

// Made-up values. "Now" is Wednesday 2026-12-23 23:30 in Mexico City, so the last day is Tuesday the
// 22nd: the current week has two days and the last complete one goes from the 14th to the 20th.
const NOW = new Date('2026-12-24T05:30:00Z');
const FIRST_WEEK = '2026-09-21';
const LAST_WEEK = '2026-12-14';

describe('GET /body', () => {
  let app: INestApplication;
  let db: DataSource;
  let userId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
  });

  beforeEach(async () => {
    await db.query('DELETE FROM user_sessions');
    await db.query('DELETE FROM users');
    userId = (await app.get(UsersService).create(EMAIL, PASSWORD)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  const day = (date: string, weight: number | null, bodyFat: number | null = null, user = userId) =>
    db.query('INSERT INTO daily_summary (user_id, day, weight_kg, body_fat_pct) VALUES ($1, $2, $3, $4)', [
      user, date, weight, bodyFat,
    ]);
  const body = (query: PeriodQuery = DEFAULT_PERIOD, now = NOW) => app.get(BodyService).body(userId, query, now);
  const login = async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.204' }).send({ email: EMAIL, password: PASSWORD });
    return agent;
  };

  it('answers 401 without a session', async () => {
    expect((await request(app.getHttpServer()).get('/body')).status).toBe(401);
  });

  it('answers 200 with nulls and one gap of 13 weeks for a user without data', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.203' }).send({ email: EMAIL, password: PASSWORD });
    const res = await agent.get('/body');
    expect(res.status).toBe(200);
    const { weight, bodyFat } = res.body;
    expect(weight).toMatchObject({ latest: null, average: null, limitKg: null, usualRange: null });
    expect(bodyFat).toMatchObject({ latest: null, average: null, change: null });
    for (const [{ series }, label] of [[weight, 'Sin pesajes, 13 semanas'], [bodyFat, 'Sin mediciones, 13 semanas']]) {
      expect(series.points).toHaveLength(13);
      expect(series.points.every((p: { value: number | null }) => p.value === null)).toBe(true);
      expect(series.gaps).toEqual([{ ...series.range, kind: 'no_weigh_ins', label }]);
    }
  });

  it('shows 13 complete weeks; neither the current week nor an older one counts', async () => {
    await day(addDays(FIRST_WEEK, -1), 99, 40);
    for (let week = 0; week < 13; week++) await day(addDays(FIRST_WEEK, 7 * week), 80 + week);
    await day('2026-12-21', 70, 10);
    const { asOf, weight, bodyFat } = await body();
    expect(asOf).toBe('2026-12-22');
    expect(weight.series?.range).toEqual({ from: FIRST_WEEK, to: '2026-12-20' });
    expect(weight.series?.points.map((p) => p.value)).toEqual([80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92]);
    expect(weight).toMatchObject({
      latest: { value: 92, weekStart: LAST_WEEK, lowConfidence: true },
      average: 86,
      usualRange: { low: 83, high: 89 },
    });
    expect(bodyFat).toMatchObject({ latest: null, average: null });
  });

  it('the latest value is the last week with data, and says which week it is', async () => {
    for (const date of ['2026-12-07', '2026-12-08', '2026-12-09']) await day(date, 80);
    expect((await body()).weight.latest).toEqual({ value: 80, weekStart: '2026-12-07', lowConfidence: false });
  });

  it('averages the days with data, not the weeks', async () => {
    await day('2026-12-07', 90);
    for (const date of ['2026-12-14', '2026-12-15', '2026-12-16']) await day(date, 86);
    expect((await body()).weight.average).toBe(87);
  });

  it('measures the change of body fat between the first and the last week with data', async () => {
    await day(FIRST_WEEK, null, 28);
    expect((await body()).bodyFat.change).toBeNull();
    await day('2026-11-02', null, 29);
    await day(LAST_WEEK, null, 27.4);
    expect((await body()).bodyFat.change).toEqual({ delta: -0.6, weeks: 12 });
  });

  it('a week with weight and no body fat is a gap only in body fat', async () => {
    for (let week = 0; week < 13; week++) await day(addDays(FIRST_WEEK, 7 * week), 80, week === 5 ? null : 25);
    const { weight, bodyFat } = await body();
    expect(weight.series?.gaps).toEqual([]);
    expect(bodyFat.series?.gaps).toEqual([
      { from: '2026-10-26', to: '2026-11-01', kind: 'no_weigh_ins', label: 'Sin mediciones, 1 semana' },
    ]);
  });

  it('has the limit of the user, or null', async () => {
    expect((await body()).weight.limitKg).toBeNull();
    await app.get(UserSettingsRepository).update(userId, { weightLimitKg: 95.5 });
    expect((await body()).weight.limitKg).toBe(95.5);
  });

  it('never reads another user', async () => {
    const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    await day(LAST_WEEK, 60, 15, other);
    const { weight, bodyFat } = await body();
    expect([weight.latest, bodyFat.latest]).toEqual([null, null]);
  });

  it('has the same weekly weights as Inicio', async () => {
    for (let i = 0; i < 100; i += 3) await day(addDays('2026-12-22', -i), 80 + (i % 7) / 10);
    const { weightSeries } = await app.get(HomeService).home(userId, NOW);
    expect(weightSeries.points.every((p) => p.value !== null)).toBe(true);
    expect((await body()).weight.series?.points.slice(-12)).toEqual(weightSeries.points);
  });

  describe('by period', () => {
    const RANGE_90D = { from: FIRST_WEEK, to: '2026-12-20' };
    const BEFORE_90D = { from: '2026-06-22', to: '2026-09-20' };

    it('without parameters is 90 days, with the period and without comparison or context', async () => {
      await day('2026-09-02', 80, 25);
      const result = await body();
      expect(result).toMatchObject({
        period: { key: '90d', range: RANGE_90D, firstDay: '2026-09-02' },
        comparison: null,
        weight: { context: null, comparison: null },
        bodyFat: { context: null, comparison: null },
      });
    });

    it('7d is the last complete week, with the four weeks before as context', async () => {
      for (let week = 0; week < 13; week++) await day(addDays(FIRST_WEEK, 7 * week), 80 + week);
      await day('2026-12-16', 93);
      const { period, weight } = await body({ key: '7d', compare: false });
      expect(period.range).toEqual({ from: LAST_WEEK, to: '2026-12-20' });
      expect(weight.series?.points).toEqual([{ date: LAST_WEEK, value: 92.5, lowConfidence: true }]);
      expect(weight).toMatchObject({ average: 92.5, usualRange: null });
      expect(weight.context).toEqual({
        range: { from: '2026-11-16', to: '2026-12-13' },
        points: [88, 89, 90, 91].map((value, i) => ({ date: addDays('2026-11-16', 7 * i), value, lowConfidence: true })),
        gaps: [],
      });
    });

    it('compares 90 days with the 13 weeks before them, day by day', async () => {
      // Antes: 93 every Monday and on its last Sunday. Ahora: 88 on its first Monday, then 92.
      for (let week = 0; week < 13; week++) await day(addDays(BEFORE_90D.from, 7 * week), 93);
      await day(BEFORE_90D.to, 93);
      for (let week = 0; week < 13; week++) await day(addDays(FIRST_WEEK, 7 * week), week === 0 ? 88 : 92);
      // Body fat: 3 weeks before, 4 are needed.
      for (let week = 0; week < 3; week++) await db.query('UPDATE daily_summary SET body_fat_pct = 25 WHERE user_id = $1 AND day = $2', [userId, addDays(BEFORE_90D.from, 7 * week)]);
      for (let week = 0; week < 13; week++) await db.query('UPDATE daily_summary SET body_fat_pct = 24 WHERE user_id = $1 AND day = $2', [userId, addDays(FIRST_WEEK, 7 * week)]);

      const { comparison, weight, bodyFat } = await body({ key: '90d', compare: true });
      expect(comparison).toEqual({ kind: 'average', beforeRange: BEFORE_90D, nowRange: RANGE_90D });
      expect(weight.comparison).toEqual({ status: 'ok', before: 93, now: 91.7, change: -1.3, beforeRange: BEFORE_90D, nowRange: RANGE_90D });
      expect(weight.comparison?.now).toBe(weight.average);
      expect([weight.context, bodyFat.context]).toEqual([null, null]);
      expect(bodyFat.comparison).toEqual({
        status: 'no_data_to_compare', before: null, now: null, change: null, beforeRange: BEFORE_90D, nowRange: RANGE_90D,
      });
    });

    it('in all, starts on the week of the first weight or body fat, and compares the first week with the last', async () => {
      await db.query('INSERT INTO daily_summary (user_id, day, steps) VALUES ($1, $2, 9000)', [userId, '2026-01-01']);
      await day('2026-08-12', null, 26);
      await day('2026-09-02', 82);
      await day('2026-11-03', 81, 25.5);
      await day('2026-12-15', 80);
      const { period, comparison, weight, bodyFat } = await body({ key: 'all', compare: true });
      expect(period).toEqual({ key: 'all', range: { from: '2026-08-10', to: '2026-12-20' }, firstDay: '2026-08-12' });
      expect(weight.series?.points).toHaveLength(19);
      expect(weight.comparison).toMatchObject({ before: 82, now: 80, change: -2, beforeRange: { from: '2026-08-31', to: '2026-09-06' }, nowRange: { from: LAST_WEEK, to: '2026-12-20' } });
      expect(bodyFat.comparison).toMatchObject({ before: 26, now: 25.5, change: -0.5, beforeRange: { from: '2026-08-10', to: '2026-08-16' } });
      expect(comparison).toEqual({ kind: 'first_last', beforeRange: { from: '2026-08-10', to: '2026-08-16' }, nowRange: { from: LAST_WEEK, to: '2026-12-20' } });
    });

    it('in the first days of January, has no complete week of the year and does not fail', async () => {
      await day('2025-12-29', 80, 25);
      const result = await body({ key: 'ytd', compare: true }, new Date('2026-01-04T18:00:00Z'));
      expect(result).toMatchObject({
        asOf: '2026-01-03',
        period: { key: 'ytd', range: null, firstDay: '2025-12-29' },
        comparison: { kind: 'first_last', beforeRange: null, nowRange: null },
        weight: { latest: null, average: null, usualRange: null, series: null, context: null },
        bodyFat: { latest: null, average: null, change: null, series: null, context: null },
      });
      expect(result.weight.comparison).toEqual({ status: 'no_data_to_compare', before: null, now: null, change: null, beforeRange: null, nowRange: null });
    });

    it('answers 200 in every period for a user without data, and reads the query', async () => {
      const agent = await login();
      for (const period of ['7d', '30d', '90d', 'ytd', 'all']) {
        for (const compare of ['previous', 'none']) {
          const res = await agent.get('/body').query({ period, compare });
          expect(res.status).toBe(200);
          expect(res.body.period).toMatchObject({ key: period, firstDay: null });
          expect(res.body.comparison === null).toBe(compare === 'none');
        }
      }
    });

    it('answers 400 to a malformed period', async () => {
      const agent = await login();
      for (const query of ['period=x', 'compare=yes', 'period=7d&period=30d', 'period=30d&from=2026-01-01']) {
        const res = await agent.get(`/body?${query}`);
        expect(res.status).toBe(400);
        expect(res.body.error).toBe('INVALID_PERIOD');
      }
    });
  });
});
