import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { addDays } from '../src/common/local-day';
import { ActivityService } from '../src/reports/activity.service';
import { DEFAULT_PERIOD } from '../src/reports/period-query';
import type { PeriodQuery } from '../src/rules/period';
import { UserSettingsRepository } from '../src/settings/user-settings.repository';
import { UsersService } from '../src/users/users.service';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };

// Made-up values. "Now" is 2026-12-21 23:30 in Mexico City, already the 22nd in UTC.
const NOW = new Date('2026-12-22T05:30:00Z');
const LAST_DAY = '2026-12-20';
const FIRST_DAY = '2026-09-22'; // 90 days, both included

type Column =
  | 'active_kcal' | 'basal_kcal' | 'total_kcal' | 'steps' | 'exercise_min' | 'sleep_min'
  | 'resting_hr' | 'hrv_sdnn' | 'vo2max' | 'weight_kg';

describe('GET /activity', () => {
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
  const activity = (query: PeriodQuery = DEFAULT_PERIOD, now = NOW) => app.get(ActivityService).activity(userId, query, now);
  const login = async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.205' }).send({ email: EMAIL, password: PASSWORD });
    return agent;
  };
  const everyDay = async (from: string, to: string, values: (date: string) => Partial<Record<Column, number>>) => {
    for (let date = from; date <= to; date = addDays(date, 1)) await day(date, values(date));
  };
  const valueOn = (series: { points: { date: string; value: number | null }[] }, date: string) =>
    series.points.find((p) => p.date === date)?.value;

  it('answers 401 without a session', async () => {
    expect((await request(app.getHttpServer()).get('/activity')).status).toBe(401);
  });

  it('answers 200 with nulls for a user without data', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.203' }).send({ email: EMAIL, password: PASSWORD });
    const res = await agent.get('/activity');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ stepsGoal: 10000, sleepGoalMin: 420 });
    for (const name of ['activeKcal', 'totalKcalAvg7', 'steps', 'stepsAvg7', 'sleep', 'sleepAvg7']) {
      expect(res.body[name].points).toHaveLength(90);
      expect(res.body[name].points.every((p: { value: number | null }) => p.value === null)).toBe(true);
    }
    expect(res.body.fitnessMonthly).toHaveLength(12);
    expect(res.body.last14).toHaveLength(14);
    expect(res.body.last14[0]).toEqual({
      day: expect.any(String), activeKcal: null, basalKcal: null, totalKcal: null, steps: null, exerciseMin: null, sleepMin: null,
    });
  });

  it('covers the 90 days that end yesterday, for this user only', async () => {
    const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
    await day(FIRST_DAY, { active_kcal: 400.4, steps: 5000, sleep_min: 410 });
    await day(LAST_DAY, { active_kcal: 500.6, steps: 0, sleep_min: 430 });
    await day('2026-12-21', { active_kcal: 9999, steps: 99999, sleep_min: 999 });
    await day('2026-12-19', { active_kcal: 1, steps: 1, sleep_min: 1 }, other);
    const result = await activity();
    expect(result.asOf).toBe(LAST_DAY);
    for (const series of [result.activeKcal, result.steps, result.sleep, result.stepsAvg7, result.totalKcalAvg7, result.sleepAvg7]) {
      expect(series.range).toEqual({ from: FIRST_DAY, to: LAST_DAY });
      expect([series.points[0].date, series.points.at(-1)?.date]).toEqual([FIRST_DAY, LAST_DAY]);
    }
    const withData = (series: typeof result.steps) => series.points.flatMap((p) => p.value ?? []);
    expect(withData(result.activeKcal)).toEqual([400, 501]);
    expect(withData(result.steps)).toEqual([5000, 0]);
    expect(withData(result.sleep)).toEqual([410, 430]);
  });

  it('averages 7 days only with 4 or more days with data', async () => {
    for (const date of ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']) {
      await day(date, { total_kcal: 2000 + Number(date.slice(-2)), steps: 1000, sleep_min: 400 + Number(date.slice(-2)) });
    }
    const { totalKcalAvg7, stepsAvg7, sleepAvg7 } = await activity();
    expect(valueOn(totalKcalAvg7, '2026-12-12')).toBeNull();
    expect(valueOn(totalKcalAvg7, '2026-12-13')).toBe(2012); // 2011.5
    expect(valueOn(totalKcalAvg7, '2026-12-16')).toBe(2012);
    expect(valueOn(totalKcalAvg7, '2026-12-17')).toBeNull();
    expect(valueOn(stepsAvg7, '2026-12-13')).toBe(1000);
    expect(valueOn(sleepAvg7, '2026-12-12')).toBeNull();
    expect(valueOn(sleepAvg7, '2026-12-13')).toBe(412); // 411.5
    expect(valueOn(sleepAvg7, '2026-12-16')).toBe(412);
    expect(valueOn(sleepAvg7, '2026-12-17')).toBeNull();
  });

  it('the first day already averages the days before the range', async () => {
    for (let back = 0; back < 7; back++) {
      await day(addDays(FIRST_DAY, -back), { steps: 1000 * (back + 1), sleep_min: 400 + 10 * back });
    }
    const { stepsAvg7, sleepAvg7 } = await activity();
    expect(stepsAvg7.points[0].value).toBe(4000);
    expect(sleepAvg7.points[0].value).toBe(430);
  });

  it('sends weekly bars up to day 63 and daily bars after it', async () => {
    for (const offset of [0, 1, 2, 3]) {
      await day(addDays(FIRST_DAY, offset), { active_kcal: 400 + offset, steps: 5000, sleep_min: 401 + offset });
    }
    await day(addDays(FIRST_DAY, -1), { steps: 99999 }); // read for the averages, never part of a bar
    await day(LAST_DAY, { active_kcal: 500.6, steps: 9000, sleep_min: 430 });
    const { activeKcalBars, stepsBars, sleepBars } = await activity();
    const week = { from: FIRST_DAY, to: '2026-09-28', unit: 'week' };
    const last = { from: LAST_DAY, to: LAST_DAY, unit: 'day' };
    expect([activeKcalBars[0], activeKcalBars.at(-1)]).toEqual([{ ...week, value: 402 }, { ...last, value: 501 }]); // 401.5
    expect([stepsBars[0], stepsBars.at(-1)]).toEqual([{ ...week, value: 5000 }, { ...last, value: 9000 }]);
    expect([sleepBars[0], sleepBars.at(-1)]).toEqual([{ ...week, value: 403 }, { ...last, value: 430 }]); // 402.5
    expect([stepsBars[8].to, stepsBars[9].from]).toEqual(['2026-11-23', '2026-11-24']);
  });

  it('counts the days that reached each goal of the user in the 90 days', async () => {
    await app.get(UserSettingsRepository).update(userId, { stepsGoal: 8000, sleepGoalMin: 450 });
    await day(addDays(FIRST_DAY, -1), { steps: 9000, sleep_min: 500 }); // out of the range
    await day(FIRST_DAY, { steps: 8000, sleep_min: 449 });
    await day(LAST_DAY, { steps: 7999, sleep_min: 450 });
    await day('2026-12-19', { active_kcal: 300 });
    await day('2026-12-18', { steps: 12000 });
    const { stepsGoalDays, sleepGoalNights } = await activity();
    expect(stepsGoalDays).toEqual({ reached: 2, withData: 3 });
    expect(sleepGoalNights).toEqual({ reached: 1, withData: 2 });
  });

  it('names each run of days without data, and 0 is not a gap', async () => {
    for (let back = 0; back < 90; back++) {
      const date = addDays(LAST_DAY, -back);
      if (![3, 10, 11, 12].includes(back)) await day(date, { steps: back === 5 ? 0 : 8000, sleep_min: 400 });
    }
    const { steps, sleep, stepsAvg7, sleepAvg7 } = await activity();
    expect(steps.gaps).toEqual([
      { from: '2026-12-08', to: '2026-12-10', kind: 'no_watch_data', label: 'Sin datos del reloj, 3 días' },
      { from: '2026-12-17', to: '2026-12-17', kind: 'no_watch_data', label: 'Sin datos del reloj, 1 día' },
    ]);
    expect(sleep.gaps.map((gap) => gap.label)).toEqual(['Sin datos de sueño, 3 noches', 'Sin datos de sueño, 1 noche']);
    expect(stepsAvg7.gaps).toEqual([]);
    expect(sleepAvg7.gaps).toEqual([]);
  });

  it('averages fitness by month over the days with data', async () => {
    await day('2026-12-01', { vo2max: 41.1, resting_hr: 60, hrv_sdnn: 40, sleep_min: 400 });
    await day('2026-12-20', { vo2max: 41.4, resting_hr: 63, hrv_sdnn: 45 });
    await day('2026-01-01', { resting_hr: 70 });
    await day('2025-12-31', { resting_hr: 99 });
    await day('2026-12-21', { resting_hr: 200 }); // the current day never counts
    const { fitnessMonthly } = await activity();
    expect(fitnessMonthly.map((m) => m.month)).toEqual([
      '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06',
      '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12',
    ]);
    expect(fitnessMonthly[0]).toEqual({ month: '2026-01', vo2max: null, restingHr: 70, hrvSdnn: null, sleepMin: null });
    expect(fitnessMonthly[1]).toEqual({ month: '2026-02', vo2max: null, restingHr: null, hrvSdnn: null, sleepMin: null });
    expect(fitnessMonthly[11]).toEqual({ month: '2026-12', vo2max: 41.3, restingHr: 62, hrvSdnn: 43, sleepMin: 400 });
  });

  it('lists the last 14 days up to yesterday, and the total is the sum of what is shown', async () => {
    await day(LAST_DAY, { active_kcal: 500.4, basal_kcal: 1800.4, total_kcal: 2300.8, steps: 9000, exercise_min: 35, sleep_min: 415 });
    await day('2026-12-07', { active_kcal: 450 });
    await day('2026-12-06', { active_kcal: 1 });
    const { last14 } = await activity();
    expect(last14).toHaveLength(14);
    expect(last14[0]).toEqual({
      day: '2026-12-07', activeKcal: 450, basalKcal: null, totalKcal: null, steps: null, exerciseMin: null, sleepMin: null,
    });
    expect(last14[13]).toEqual({
      day: LAST_DAY, activeKcal: 500, basalKcal: 1800, totalKcal: 2300, steps: 9000, exerciseMin: 35, sleepMin: 415,
    });
  });

  it('sends the goals of the user', async () => {
    await app.get(UserSettingsRepository).update(userId, { stepsGoal: 8000, sleepGoalMin: 450 });
    expect(await activity()).toMatchObject({ stepsGoal: 8000, sleepGoalMin: 450 });
  });

  describe('by period', () => {
    // A Wednesday: the last day is Tuesday 2026-12-15 and the last complete week ends on Sunday the 13th.
    const WEDNESDAY = new Date('2026-12-16T18:00:00Z');

    it('without parameters is 90 days, with the period and without comparisons', async () => {
      await day('2026-10-01', { steps: 5000 });
      await day('2026-10-02', { weight_kg: 80 });
      expect(await activity()).toMatchObject({
        period: { key: '90d', range: { from: FIRST_DAY, to: LAST_DAY }, firstDay: '2026-10-01' },
        comparison: null,
        comparisons: null,
      });
    });

    it('7d on a Wednesday draws the days up to yesterday and compares the last complete week', async () => {
      await everyDay('2026-11-23', '2026-12-15', (date) => ({ steps: date < '2026-12-02' ? 3000 : date < '2026-12-07' ? 6000 : 8000 }));
      const result = await activity({ key: '7d', compare: true }, WEDNESDAY);
      const days = { from: '2026-12-09', to: '2026-12-15' };
      expect(result.period).toEqual({ key: '7d', range: days, firstDay: '2026-11-23' });
      for (const series of [result.steps, result.stepsAvg7, result.activeKcal, result.sleep]) expect(series.range).toEqual(days);
      expect(result.stepsBars).toHaveLength(7);
      expect(result.stepsBars.every(({ unit }) => unit === 'day')).toBe(true);
      const before = { from: '2026-11-30', to: '2026-12-06' };
      const now = { from: '2026-12-07', to: '2026-12-13' };
      expect(result.comparison).toEqual({ kind: 'average', beforeRange: before, nowRange: now });
      expect(result.comparisons?.steps).toEqual({ status: 'ok', before: 5143, now: 8000, change: 2857, beforeRange: before, nowRange: now });
      expect(result.comparisons?.sleepMin).toMatchObject({ status: 'no_data_to_compare', before: null });
    });

    it('the 7-day average of the first day of the period uses the 6 days before it', async () => {
      const first = addDays(LAST_DAY, -29);
      for (let back = 0; back < 7; back++) await day(addDays(first, -back), { steps: 1000 * (back + 1) });
      const { stepsAvg7, steps } = await activity({ key: '30d', compare: false });
      expect(steps.range.from).toBe(first);
      expect(stepsAvg7.points[0]).toEqual({ date: first, value: 4000 });
    });

    it('counts the goals only in the days of the period, and keeps the fixed months and days', async () => {
      await app.get(UserSettingsRepository).update(userId, { stepsGoal: 8000, sleepGoalMin: 450 });
      await day(addDays(LAST_DAY, -7), { steps: 9000, sleep_min: 500 }); // the day before the 7 days
      await day(addDays(LAST_DAY, -6), { steps: 9000, sleep_min: 400 });
      await day(LAST_DAY, { steps: 7000, sleep_min: 460 });
      const result = await activity({ key: '7d', compare: false });
      expect(result.stepsGoalDays).toEqual({ reached: 1, withData: 2 });
      expect(result.sleepGoalNights).toEqual({ reached: 1, withData: 2 });
      expect(result.fitnessMonthly).toHaveLength(12);
      expect(result.last14).toHaveLength(14);
      expect(result.last14[6]).toMatchObject({ day: addDays(LAST_DAY, -7), steps: 9000 });
    });

    it('in all, draws months and compares the first week of each metric with its last one', async () => {
      // A Monday, 15 months before the last day.
      await everyDay('2025-09-01', '2025-09-07', () => ({ active_kcal: 100, total_kcal: 2000, vo2max: 40 }));
      await everyDay('2025-09-08', '2025-09-14', () => ({ total_kcal: 2100 }));
      await everyDay('2026-12-14', '2026-12-20', () => ({ active_kcal: 900, total_kcal: 2500, resting_hr: 60 }));
      const result = await activity({ key: 'all', compare: true });
      expect(result.period).toEqual({ key: 'all', range: { from: '2025-09-01', to: LAST_DAY }, firstDay: '2025-09-01' });
      expect(result.activeKcalBars).toHaveLength(16);
      expect(result.activeKcalBars.every(({ unit }) => unit === 'month')).toBe(true);
      const first = { from: '2025-09-01', to: '2025-09-07' };
      const last = { from: '2026-12-14', to: LAST_DAY };
      expect(result.comparisons?.totalKcal).toEqual({ status: 'ok', before: 2000, now: 2500, change: 500, beforeRange: first, nowRange: last });
      expect(result.comparisons?.vo2max).toMatchObject({ status: 'no_data_to_compare', beforeRange: null, nowRange: null });
      expect(result.comparison).toEqual({ kind: 'first_last', beforeRange: first, nowRange: last });
    });

    it.each([
      ['January 1', '2026-01-02T18:00:00Z', 1],
      ['January 2', '2026-01-03T18:00:00Z', 2],
    ])('in ytd, on %s, draws its days without a week to compare', async (_, now, length) => {
      await everyDay('2025-12-20', '2026-01-02', () => ({ steps: 7000 }));
      const result = await activity({ key: 'ytd', compare: true }, new Date(now));
      expect(result.steps.points).toHaveLength(length);
      expect(result.steps.range.from).toBe('2026-01-01');
      expect(result.comparison).toEqual({ kind: 'first_last', beforeRange: null, nowRange: null });
      expect(result.comparisons?.steps).toMatchObject({ status: 'no_data_to_compare' });
    });

    it('answers 200 in every period for a user without data, and reads the query', async () => {
      const agent = await login();
      for (const period of ['7d', '30d', '90d', 'ytd', 'all']) {
        for (const compare of ['previous', 'none']) {
          const res = await agent.get('/activity').query({ period, compare });
          expect(res.status).toBe(200);
          expect(res.body.period).toMatchObject({ key: period, firstDay: null });
          expect(res.body.comparisons === null).toBe(compare === 'none');
          expect(res.body.last14).toHaveLength(14);
        }
      }
    });

    it('answers 400 to a malformed period', async () => {
      const agent = await login();
      for (const query of ['period=1y', 'compare=yes', 'compare=previous&compare=none']) {
        const res = await agent.get(`/activity?${query}`);
        expect(res.status).toBe(400);
        expect(res.body.error).toBe('INVALID_PERIOD');
      }
    });

    it('custom of 90 days draws 13 weekly bars, not those of 90d', async () => {
      await everyDay(FIRST_DAY, LAST_DAY, () => ({ steps: 7000 }));
      const result = await activity({ key: 'custom', compare: true, from: FIRST_DAY, to: LAST_DAY });
      expect(result.period).toEqual({ key: 'custom', range: { from: FIRST_DAY, to: LAST_DAY }, firstDay: FIRST_DAY });
      expect(result.stepsBars).toHaveLength(13);
      expect(result.stepsBars.every(({ unit }) => unit === 'week')).toBe(true);
      expect(result.steps.points).toHaveLength(90);
      expect(result.comparison).toEqual({
        kind: 'average',
        // From a Tuesday, the 90 days hold 12 complete weeks.
        beforeRange: { from: '2026-07-06', to: '2026-09-27' },
        nowRange: { from: '2026-09-28', to: LAST_DAY },
      });
    });

    it('custom that ends in the past keeps everything inside its dates', async () => {
      // Days with data before, inside and after the period, which ends a year before yesterday.
      await everyDay('2025-11-10', '2025-12-20', (date) => ({ steps: date <= '2025-12-02' ? 9000 : 12000, sleep_min: 480 }));
      await app.get(UserSettingsRepository).update(userId, { stepsGoal: 10000, sleepGoalMin: 450 });
      const result = await activity({ key: 'custom', compare: false, from: '2025-11-21', to: '2025-12-02' });
      expect(result.stepsBars).toHaveLength(12);
      expect(result.stepsBars.every(({ unit }) => unit === 'day')).toBe(true);
      expect(result.stepsBars.at(-1)).toMatchObject({ from: '2025-12-02', to: '2025-12-02', value: 9000 });
      for (const series of [result.steps, result.stepsAvg7, result.sleep, result.activeKcal, result.totalKcalAvg7]) {
        expect(series.points.filter(({ date }) => date < '2025-11-21' || date > '2025-12-02')).toEqual([]);
      }
      expect(result.stepsAvg7.points).toHaveLength(12);
      expect(result.stepsGoalDays).toEqual({ reached: 0, withData: 12 });
      expect(result.sleepGoalNights).toEqual({ reached: 12, withData: 12 });
    });
  });
});
