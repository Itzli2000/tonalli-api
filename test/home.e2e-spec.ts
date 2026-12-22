import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { addDays } from '../src/common/local-day';
import { HomeService } from '../src/reports/home.service';
import { UserSettingsRepository } from '../src/settings/user-settings.repository';
import { UsersService } from '../src/users/users.service';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };

// Made-up values. "Now" is Monday 2026-12-21 23:30 in Mexico City, already the 22nd in UTC, so the
// last day is Sunday the 20th and its week (from the 14th) is complete.
const NOW = new Date('2026-12-22T05:30:00Z');
const LAST_DAY = '2026-12-20';

type Column = 'weight_kg' | 'body_fat_pct' | 'total_kcal' | 'steps' | 'sleep_min' | 'strength_sessions';

describe('GET /home', () => {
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

  const day = (date: string, values: Partial<Record<Column, number>>, user = userId) => {
    const columns = Object.keys(values);
    return db.query(
      `INSERT INTO daily_summary (user_id, day, ${columns.join(', ')}) VALUES ($1, $2, ${columns.map((_, i) => `$${i + 3}`).join(', ')})`,
      [user, date, ...Object.values(values)],
    );
  };
  const home = (now = NOW) => app.get(HomeService).home(userId, now);
  const limit = (weightLimitKg: number) => app.get(UserSettingsRepository).update(userId, { weightLimitKg });

  it('answers 401 without a session', async () => {
    expect((await request(app.getHttpServer()).get('/home')).status).toBe(401);
  });

  it('answers 200 with nulls for a user without data', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.202' }).send({ email: EMAIL, password: PASSWORD });
    const res = await agent.get('/home');
    expect(res.status).toBe(200);
    const noData = (window: string) => ({ status: 'no_data_to_compare', previous: null, delta: null, window });
    expect(res.body.indicators).toEqual({
      weight: { value: null, unit: 'kg', asOf: null, stale: false, comparison: noData('4w') },
      bodyFat: { value: null, unit: '%', asOf: null, stale: false, comparison: noData('4w') },
      energy: { value: null, unit: 'kcal', comparison: noData('30d') },
      sleep: { value: null, unit: 'min', goal: 420 },
      steps: { value: null, unit: 'steps', goal: 10000 },
      strength: { value: null, unit: 'sessions', comparison: noData('month') },
    });
    expect(res.body.weightSeries.points).toHaveLength(12);
    expect(res.body.weightSeries.points.every((p: { value: number | null }) => p.value === null)).toBe(true);
    expect(res.body).toMatchObject({
      marginToLimitKg: null, weightLimitKg: null, weightAlert: null, staleSources: [],
      summary: 'Aún no hay datos suficientes para un resumen.',
    });
    expect(res.body).not.toHaveProperty('usualRange'); // only Cuerpo draws it
  });

  describe('weight', () => {
    it('compares the week with the one 4 weeks earlier, and measures the margin to the limit', async () => {
      await day('2026-12-14', { weight_kg: 78.2, body_fat_pct: 24 });
      await day('2026-12-18', { weight_kg: 78.4, body_fat_pct: 25 });
      await day('2026-11-16', { weight_kg: 79 });
      await day('2026-11-23', { weight_kg: 90 });
      await limit(80);
      const result = await home();
      expect(result.asOf).toBe(LAST_DAY);
      expect(result.indicators.weight).toEqual({
        value: 78.3, unit: 'kg', asOf: '2026-12-18', stale: false,
        comparison: { status: 'ok', previous: 79, delta: -0.7, window: '4w' },
      });
      expect(result.indicators.bodyFat).toMatchObject({ value: 24.5, comparison: { status: 'no_data_to_compare' } });
      expect(result).toMatchObject({ weightLimitKg: 80, marginToLimitKg: 1.7 });
    });

    it('has no margin without a limit', async () => {
      await day(LAST_DAY, { weight_kg: 78 });
      expect((await home()).marginToLimitKg).toBeNull();
    });

    it('uses the current week as soon as it has a weigh-in, but keeps it out of the series', async () => {
      await day('2026-12-14', { weight_kg: 78 });
      await day('2026-12-21', { weight_kg: 77 });
      const result = await home(new Date('2026-12-23T05:30:00Z')); // the 22nd in Mexico City
      expect(result.indicators.weight).toMatchObject({ value: 77, asOf: '2026-12-21' });
      expect(result.weightSeries.range).toEqual({ from: '2026-09-28', to: LAST_DAY });
      expect(result.weightSeries.points.at(-1)).toEqual({ date: '2026-12-14', value: 78, lowConfidence: true });
    });

    it.each([
      ['2026-12-13', false], // its week ended exactly 7 days before
      ['2026-12-06', true],
    ])('without weigh-ins this week, uses the latest week that has them: %s, stale %s', async (date, stale) => {
      await day(date, { weight_kg: 78 });
      expect((await home()).indicators.weight).toMatchObject({ value: 78, asOf: date, stale });
    });

    it('names the weeks without weigh-ins', async () => {
      for (let week = 0; week < 12; week++) {
        if (![2, 5, 6].includes(week)) await day(addDays(LAST_DAY, -7 * week), { weight_kg: 78 + week / 10 });
      }
      const { weightSeries } = await home();
      expect(weightSeries.points.map((p) => p.value)).toEqual([79.1, 79, 78.9, 78.8, 78.7, null, null, 78.4, 78.3, null, 78.1, 78]);
      expect(weightSeries.gaps).toEqual([
        { from: '2026-11-02', to: '2026-11-15', kind: 'no_weigh_ins', label: 'Sin pesajes, 2 semanas' },
        { from: '2026-11-30', to: '2026-12-06', kind: 'no_weigh_ins', label: 'Sin pesajes, 1 semana' },
      ]);
    });
  });

  it('averages energy over 30 days against the 30 before, by the days with data', async () => {
    await day('2026-12-20', { total_kcal: 2500 });
    await day('2026-11-21', { total_kcal: 2400 });
    await day('2026-11-20', { total_kcal: 2100 });
    await day('2026-10-22', { total_kcal: 1900 });
    await day('2026-10-21', { total_kcal: 9000 });
    expect((await home()).indicators.energy).toEqual({
      value: 2450, unit: 'kcal', comparison: { status: 'ok', previous: 2000, delta: 450, window: '30d' },
    });
  });

  it('averages sleep over 14 days and steps over 30, next to their goals', async () => {
    await app.get(UserSettingsRepository).update(userId, { sleepGoalMin: 450, stepsGoal: 8000 });
    await day('2026-12-20', { sleep_min: 400, steps: 9000 });
    await day('2026-12-07', { sleep_min: 420, steps: 0 });
    await day('2026-12-06', { sleep_min: 900, steps: 9000 });
    await day('2026-11-20', { steps: 90000 });
    const { indicators } = await home();
    expect(indicators.sleep).toEqual({ value: 410, unit: 'min', goal: 450 });
    expect(indicators.steps).toEqual({ value: 6000, unit: 'steps', goal: 8000 });
  });

  it('counts strength sessions this month against all of last month', async () => {
    await day('2026-12-01', { strength_sessions: 1 });
    await day('2026-12-20', { strength_sessions: 2 });
    await day('2026-11-30', { strength_sessions: 4 });
    await day('2026-11-01', { strength_sessions: 1 });
    await day('2026-10-31', { strength_sessions: 9 });
    expect((await home()).indicators.strength).toEqual({
      value: 3, unit: 'sessions', comparison: { status: 'ok', previous: 5, delta: -2, window: 'month' },
    });
  });

  it('never counts the current day nor another user', async () => {
    const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    await day(LAST_DAY, { weight_kg: 78, steps: 5000, strength_sessions: 1 });
    await day('2026-12-21', { weight_kg: 99, steps: 99999, strength_sessions: 9 });
    await day(LAST_DAY, { weight_kg: 60, steps: 1, strength_sessions: 7 }, other);
    const { indicators } = await home();
    expect([indicators.weight.value, indicators.steps.value, indicators.strength.value]).toEqual([78, 5000, 1]);
  });

  describe('summary', () => {
    const nights = async (count: number) => {
      for (let i = 0; i < count; i++) await day(addDays(LAST_DAY, -i), { sleep_min: i < 4 ? 400 : 420 });
    };

    it('counts the short nights of the last 7', async () => {
      await nights(7);
      expect((await home()).summary).toContain('Dormiste menos de 7 horas cuatro de las últimas siete noches.');
    });

    it('says nothing about sleep when one of the 7 nights has no data', async () => {
      await nights(6);
      expect((await home()).summary).not.toContain('Dormiste');
    });

    it('on the 1st, does not call last month "este mes"', async () => {
      await day('2026-12-31', { strength_sessions: 1 });
      expect((await home(new Date('2027-01-01T18:00:00Z'))).summary).not.toContain('este mes');
    });
  });

  describe('weight alert', () => {
    const limitKg = 70;
    const above = async (dates: string[]) => {
      for (const date of dates) await day(date, { weight_kg: 71 });
    };

    it('warns after 3 complete weeks above the limit, however long ago the streak started', async () => {
      // 30 weeks with weigh-ins: more than the 17 that the rest of Inicio reads.
      const weeks = Array.from({ length: 30 }, (_, week) => addDays(LAST_DAY, -7 * week - 6));
      await above(weeks);
      await limit(limitKg);
      expect((await home()).weightAlert).toEqual({ weeksAbove: 30, limitKg, since: weeks.at(-1) });
    });

    it('waits for the number of weeks in the settings', async () => {
      await above(['2026-11-30', '2026-12-07', '2026-12-14']);
      await limit(limitKg);
      await app.get(UserSettingsRepository).update(userId, { alertWeeks: 4 });
      expect((await home()).weightAlert).toBeNull();
    });

    it('leaves out the current week and the weigh-ins of another user', async () => {
      const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
      await above(['2026-11-30', '2026-12-07', '2026-12-14']);
      await day('2026-12-21', { weight_kg: 60 });
      await day(LAST_DAY, { weight_kg: 50 }, other);
      await limit(limitKg);
      expect((await home()).weightAlert).toEqual({ weeksAbove: 3, limitKg, since: '2026-11-30' });
    });
  });

  describe('stale sources', () => {
    const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
    const status = (source: string, values: { data?: number; run?: number; error?: string }) =>
      db.query(
        'INSERT INTO source_status (user_id, source, last_data_at, last_run_at, last_error) VALUES ($1, $2, $3, $4, $5)',
        [userId, source, values.data ? hoursAgo(values.data) : null, values.run ? hoursAgo(values.run) : null, values.error ?? null],
      );

    it('Health is stale after 36 hours without data', async () => {
      await status('health', { data: 35 });
      expect((await home()).staleSources).toEqual([]);
      await db.query('DELETE FROM source_status');
      await status('health', { data: 37 });
      expect((await home()).staleSources).toEqual([{ source: 'health', lastDataAt: hoursAgo(37) }]);
    });

    it('Hevy is not stale for resting days: only when the sync stops', async () => {
      await status('hevy', { data: 24 * 10, run: 1 });
      expect((await home()).staleSources).toEqual([]);
      await db.query('DELETE FROM source_status');
      await status('hevy', { data: 24 * 10, run: 25 });
      expect((await home()).staleSources).toMatchObject([{ source: 'hevy' }]);
    });

    it('Hevy is stale when its last sync failed', async () => {
      await status('hevy', { data: 2, run: 2, error: 'HEVY_UNAVAILABLE' });
      expect((await home()).staleSources).toMatchObject([{ source: 'hevy' }]);
    });
  });
});
