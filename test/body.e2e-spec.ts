import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { addDays } from '../src/common/local-day';
import { DailyRepository } from '../src/daily/daily.repository';
import { RenphoIngestService } from '../src/renpho/renpho-ingest.service';
import { BodyService } from '../src/reports/body.service';
import { DEFAULT_PERIOD } from '../src/reports/period-query';
import { HomeService } from '../src/reports/home.service';
import type { PeriodQuery } from '../src/rules/period';
import { UserSettingsRepository } from '../src/settings/user-settings.repository';
import { UsersService } from '../src/users/users.service';
import { renphoCsv, renphoRow } from './fixtures/renpho-csv';
import { createTestApp, deleteUsers, loginAs } from './support/app';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';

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
    app = await createTestApp();
    db = app.get(DataSource);
  });

  beforeEach(async () => {
    await deleteUsers(db);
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
  // Logins are limited by IP, so a test can bring its own.
  const login = (ip = '198.51.100.204') => loginAs(app, { email: EMAIL, password: PASSWORD, ip });

  it('answers 401 without a session', async () => {
    expect((await request(app.getHttpServer()).get('/body')).status).toBe(401);
  });

  it('answers 200 with nulls and one gap of 13 weeks for a user without data', async () => {
    const agent = await loginAs(app, { email: EMAIL, password: PASSWORD, ip: '198.51.100.203' });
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

    it('7d is the 7 days that end today, one point per day', async () => {
      await day('2026-12-16', 99, 40); // the day before them
      await day('2026-12-18', 80.44, 25);
      await day('2026-12-21', 81, 24.5);
      await day('2026-12-23', 80, 24.2);
      const { asOf, period, weight, bodyFat } = await body({ key: '7d', compare: false });
      const range = { from: '2026-12-17', to: '2026-12-23' };
      expect(asOf).toBe('2026-12-23');
      expect(period).toEqual({ key: '7d', unit: 'day', range, firstDay: '2026-12-16' });
      expect(weight).toEqual({
        latest: { value: 80, weekStart: '2026-12-21', lowConfidence: false, day: '2026-12-23' },
        average: 80.5,
        daysWithData: 3,
        series: {
          range,
          points: [null, 80.4, null, null, 81, null, 80].map((value, i) => ({ date: addDays(range.from, i), value })),
          gaps: [
            { from: '2026-12-17', to: '2026-12-17', kind: 'no_weigh_ins', label: 'Sin pesajes, 1 día' },
            { from: '2026-12-19', to: '2026-12-20', kind: 'no_weigh_ins', label: 'Sin pesajes, 2 días' },
            { from: '2026-12-22', to: '2026-12-22', kind: 'no_weigh_ins', label: 'Sin pesajes, 1 día' },
          ],
        },
        context: null,
        limitKg: null,
        usualRange: null,
        comparison: null,
      });
      expect(bodyFat.change).toEqual({ delta: -0.8, weeks: 0, days: 5 });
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

    describe('composition', () => {
      // Fat mass for the 16 weeks from August 31 on; muscle mass only from November 2 on, as if the CSV started there.
      const FIRST_DATA = '2026-08-31';
      const CSV_START = '2026-11-02';
      const history = async () => {
        for (let week = 0; week < 16; week++) {
          const date = addDays(FIRST_DATA, 7 * week);
          await day(date, 80, 25);
          await db.query('UPDATE daily_summary SET fat_mass_kg = $3, muscle_mass_kg = $4 WHERE user_id = $1 AND day = $2', [
            userId, date, week < 3 ? 22 : 20, date < CSV_START ? null : date === LAST_WEEK ? 55.5 : 55,
          ]);
        }
      };
      const values = (series: { points: { value: number | null }[] } | null) => series?.points.map((p) => p.value);

      it('in all, has muscle mass as null before it starts, over the same weeks as fat mass', async () => {
        await history();
        const { composition } = await body({ key: 'all', compare: false });
        const { fatMass, muscleMass } = composition;
        expect(values(fatMass.series)).toEqual([22, 22, 22, ...Array(13).fill(20)]);
        expect(values(muscleMass.series)).toEqual([...Array(9).fill(null), ...Array(6).fill(55), 55.5]);
        expect(muscleMass.series?.points.map((p) => p.date)).toEqual(fatMass.series?.points.map((p) => p.date));
        expect(fatMass.series?.gaps).toEqual([]);
        expect(muscleMass.series?.gaps).toEqual([
          { from: FIRST_DATA, to: '2026-11-01', kind: 'no_weigh_ins', label: 'Sin datos de la báscula, 9 semanas' },
        ]);
        expect(fatMass).toMatchObject({
          latest: { value: 20, weekStart: LAST_WEEK, lowConfidence: true },
          average: 20.4,
          change: { delta: -2, weeks: 15 },
          context: null,
          comparison: null,
        });
        expect(muscleMass).toMatchObject({
          latest: { value: 55.5, weekStart: LAST_WEEK, lowConfidence: true },
          average: 55.1,
          change: { delta: 0.5, weeks: 6 },
          context: null,
          comparison: null,
        });
      });

      it('compares both, and leaves the comparison of the screen to weight and body fat', async () => {
        await history();
        // A weigh-in of the scale older than the rest: muscle mass compares from a week that weight does not.
        await db.query(`INSERT INTO daily_summary (user_id, day, muscle_mass_kg) VALUES ($1, '2026-08-17', 54)`, [userId]);
        const query = { key: 'all' as const, compare: true };
        const { comparison, composition } = await body(query);
        const lastWeek = { from: LAST_WEEK, to: '2026-12-20' };
        expect(composition.fatMass.comparison).toEqual({
          status: 'ok', before: 22, now: 20, change: -2, beforeRange: { from: FIRST_DATA, to: '2026-09-06' }, nowRange: lastWeek,
        });
        expect(composition.muscleMass.comparison).toEqual({
          status: 'ok', before: 54, now: 55.5, change: 1.5, beforeRange: { from: '2026-08-17', to: '2026-08-23' }, nowRange: lastWeek,
        });
        expect(comparison).toEqual({ kind: 'first_last', beforeRange: { from: FIRST_DATA, to: '2026-09-06' }, nowRange: lastWeek });
      });

      it('compares 90 days with the 13 weeks before them', async () => {
        for (let week = 1; week <= 26; week++) {
          await db.query('INSERT INTO daily_summary (user_id, day, muscle_mass_kg) VALUES ($1, $2, $3)', [
            userId, addDays(LAST_WEEK, -7 * (week - 1)), week <= 13 ? 56 : 55,
          ]);
        }
        const { composition } = await body({ key: '90d', compare: true });
        expect(composition.muscleMass.comparison).toMatchObject({ status: 'ok', before: 55, now: 56, change: 1 });
      });

      it('in 30d, goes by days, and both series have the same ones', async () => {
        await history();
        const { composition } = await body({ key: '30d', compare: false });
        const { fatMass, muscleMass } = composition;
        expect(muscleMass.series?.points).toHaveLength(30);
        expect(muscleMass.series?.points.map((p) => p.date)).toEqual(fatMass.series?.points.map((p) => p.date));
        // The Mondays from November 30 to December 14.
        expect(muscleMass).toMatchObject({ average: 55.2, daysWithData: 3, context: null, change: { delta: 0.5, weeks: 2, days: 14 } });
        expect(muscleMass.series?.gaps.at(-1)?.label).toBe('Sin datos de la báscula, 9 días');
      });

      it('has no fat mass on a day with muscle mass and no fat mass, and says so', async () => {
        await db.query('INSERT INTO daily_summary (user_id, day, muscle_mass_kg) VALUES ($1, $2, 55)', [userId, LAST_WEEK]);
        const { composition } = await body();
        const { fatMass, muscleMass } = composition;
        expect(muscleMass.latest?.value).toBe(55);
        expect(fatMass).toMatchObject({ latest: null, average: null, change: null });
        expect(fatMass.series?.gaps).toEqual([{ ...fatMass.series?.range, kind: 'no_weigh_ins', label: 'Sin pesajes, 13 semanas' }]);
      });

      it('has every figure of muscle mass null without scale data, over HTTP', async () => {
        await day(LAST_WEEK, 80, 25);
        const res = await (await login()).get('/body').query({ compare: 'previous' });
        const { muscleMass } = res.body.composition;
        expect(muscleMass).toMatchObject({
          latest: null,
          average: null,
          change: null,
          context: null,
          comparison: { status: 'no_data_to_compare', before: null, now: null, change: null },
        });
        expect(muscleMass.series.points.every((p: { value: number | null }) => p.value === null)).toBe(true);
        expect(muscleMass.series.gaps).toEqual([{ ...muscleMass.series.range, kind: 'no_weigh_ins', label: 'Sin datos de la báscula, 13 semanas' }]);
      });
    });

    describe('scale latest', () => {
      type Row = ReturnType<typeof renphoRow>;
      const upload = async (rows: Row[], user = userId) => {
        await app.get(RenphoIngestService).upload(user, Buffer.from(renphoCsv(rows)));
        // The upload rebuilds up to the real yesterday; the tests have their own "now".
        await app.get(DailyRepository).rebuildAll(user, NOW);
      };
      const uploadedDaysAgo = (days: number) =>
        db.query(`UPDATE source_status SET last_data_at = $2 WHERE user_id = $1 AND source = 'renpho'`, [
          userId, new Date(NOW.getTime() - days * 86_400_000),
        ]);
      const metric = (key: string, value: number | null, date: string | null, change: number | null = null, previousDay: string | null = null) =>
        ({ key, value, day: date, change, previousDay });

      it('is null before any upload, over HTTP, whatever another user uploaded', async () => {
        const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
        await upload([renphoRow({ date: '2026.12.10' })], other);
        const res = await (await login('198.51.100.205')).get('/body');
        expect(res.status).toBe(200);
        expect(res.body.scaleLatest).toBeNull();
      });

      it('has the latest morning value of the 7 metrics and their change, each with its own day', async () => {
        await upload([
          renphoRow({ date: '2026.11.10' }),
          // Only an evening weigh-in exactly 30 days before the latest: not one to compare with.
          renphoRow({ date: '2026.11.14', time: '21:00:00', muscle_mass_kg: '40', protein_pct: '10' }),
        ]);
        await upload([
          renphoRow({
            date: '2026.12.10', visceral_fat: '7', body_water_pct: '56', muscle_mass_kg: '51', bone_mass_kg: '3',
            protein_pct: '18', bmr_kcal: '1610', metabolic_age: '29',
          }),
          renphoRow({ date: '2026.12.14', time: '11:59:59', muscle_mass_kg: '--', protein_pct: '--' }),
          renphoRow({ date: '2026.12.14', time: '12:00:00', muscle_mass_kg: '60', protein_pct: '30', bmr_kcal: '1900' }),
        ]);
        // Another user weighs in later, with other values for all 7: none of it is this user's.
        const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
        await upload([
          renphoRow({
            date: '2026.12.16', visceral_fat: '12', body_water_pct: '48', muscle_mass_kg: '70', bone_mass_kg: '4',
            protein_pct: '22', bmr_kcal: '2000', metabolic_age: '45',
          }),
        ], other);
        const { scaleLatest } = await body();
        const [d14, d10, nov10] = ['2026-12-14', '2026-12-10', '2026-11-10'];
        expect(scaleLatest?.metrics).toEqual([
          metric('visceral_fat', 8, d14, 0, nov10),
          metric('body_water_pct', 55.5, d14, 0, nov10),
          metric('muscle_mass_kg', 51, d10, 0.8, nov10),
          metric('bone_mass_kg', 2.9, d14, 0, nov10),
          metric('protein_pct', 18, d10, 0.7, nov10),
          metric('bmr_kcal', 1600, d14, 0, nov10),
          metric('metabolic_age', 30, d14, 0, nov10),
        ]);
        expect(scaleLatest?.lastMeasuredAt).toEqual(new Date('2026-12-14T18:00:00Z'));
      });

      it('has the weigh-in of today, in every period', async () => {
        await upload([renphoRow({ date: '2026.12.23' })]);
        for (const key of ['7d', '90d'] as const) {
          expect((await body({ key, compare: false })).scaleLatest?.metrics.map((m) => m.day)).toEqual(Array(7).fill('2026-12-23'));
        }
      });

      it('a weigh-in from 04:00 on goes before one made after midnight', async () => {
        await upload([
          renphoRow({ date: '2026.12.10', time: '01:30:00', muscle_mass_kg: '60', protein_pct: '30', bmr_kcal: '1900' }),
          renphoRow({ date: '2026.12.10', time: '06:00:00', muscle_mass_kg: '50', protein_pct: '17', bmr_kcal: '1600' }),
        ]);
        const values = Object.fromEntries((await body()).scaleLatest!.metrics.map(({ key, value }) => [key, value]));
        expect(values).toMatchObject({ muscle_mass_kg: 50, protein_pct: 17, bmr_kcal: 1600 });
      });

      it('keeps to its 7 metrics with a weigh-in that has only a weight', async () => {
        await upload([
          renphoRow({
            date: '2026.12.10', visceral_fat: '--', body_water_pct: '--', muscle_mass_kg: '--', bone_mass_kg: '--',
            protein_pct: '--', bmr_kcal: '--', metabolic_age: '--',
          }),
        ]);
        const { scaleLatest } = await body();
        expect(scaleLatest?.metrics).toEqual(
          ['visceral_fat', 'body_water_pct', 'muscle_mass_kg', 'bone_mass_kg', 'protein_pct', 'bmr_kcal', 'metabolic_age']
            .map((key) => metric(key, null, null)),
        );
        expect(scaleLatest).toMatchObject({ lastMeasuredAt: new Date('2026-12-10T13:30:00Z'), muscleMassSince: null });
      });

      it('takes nothing after today, but dates the last weigh-in of the file', async () => {
        await upload([renphoRow({ date: '2026.12.24' })]);
        const { scaleLatest } = await body();
        expect(scaleLatest?.lastMeasuredAt).toEqual(new Date('2026-12-24T13:30:00Z'));
        expect(scaleLatest?.metrics).toHaveLength(7);
        expect(scaleLatest?.metrics.every((m) => m.value === null && m.day === null && m.change === null)).toBe(true);
      });

      it('is the same in every period', async () => {
        await upload([renphoRow({ date: '2026.02.10' }), renphoRow({ date: '2026.03.10' })]);
        const { scaleLatest } = await body();
        expect(scaleLatest?.metrics[0]).toEqual(metric('visceral_fat', 8, '2026-03-10', 0, '2026-02-10'));
        for (const key of ['7d', '30d', 'ytd', 'all'] as const) {
          expect((await body({ key, compare: true })).scaleLatest).toEqual(scaleLatest);
        }
        expect((await body({ key: 'custom', compare: false, from: '2026-11-04', to: '2026-12-16' })).scaleLatest).toEqual(scaleLatest);
      });

      it('has the first day with muscle mass of the whole history, whatever the period and its gaps', async () => {
        // Another user has muscle mass from before: it does not count.
        const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
        await upload([renphoRow({ date: '2026.01.05' })], other);
        await upload([
          // A weigh-in without muscle mass is not where it starts.
          renphoRow({ date: '2026.02.10', muscle_mass_kg: '--' }),
          renphoRow({ date: '2026.03.10' }),
          renphoRow({ date: '2026.12.10' }),
        ]);
        for (const key of ['7d', '30d', 'all'] as const) {
          expect((await body({ key, compare: false })).scaleLatest?.muscleMassSince).toBe('2026-03-10');
        }
      });

      it('has no first day of muscle mass when no weigh-in has it', async () => {
        const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
        await upload([renphoRow({ date: '2026.03.10' })], other);
        await upload([renphoRow({ date: '2026.12.10', muscle_mass_kg: '--' })]);
        expect((await body()).scaleLatest).toMatchObject({ muscleMassSince: null });
      });

      it('says when it was uploaded and whether that is behind', async () => {
        await upload([renphoRow({ date: '2026.12.10' })]);
        await uploadedDaysAgo(44);
        expect((await body()).scaleLatest).toMatchObject({ uploadedAt: new Date(NOW.getTime() - 44 * 86_400_000), behind: false });
        await uploadedDaysAgo(46);
        expect((await body()).scaleLatest?.behind).toBe(true);
      });

      it('is behind by age alone: a failed upload does not hide it', async () => {
        await upload([renphoRow({ date: '2026.12.10' })]);
        await db.query(`UPDATE source_status SET last_error = 'INVALID_PAYLOAD', last_error_at = $2 WHERE user_id = $1 AND source = 'renpho'`, [userId, NOW]);
        await uploadedDaysAgo(46);
        expect((await body()).scaleLatest?.behind).toBe(true);
        await uploadedDaysAgo(44);
        expect((await body()).scaleLatest?.behind).toBe(false);
      });
    });

    describe('stages', () => {
      const stage = (name: string, startsOn: string, endsOn: string | null, user = userId) =>
        db.query(`INSERT INTO stages (user_id, name, kind, starts_on, ends_on) VALUES ($1, $2, 'other', $3, $4)`, [user, name, startsOn, endsOn]);
      const named = (name: string, startsOn: string, endsOn: string | null) => ({ id: expect.any(String), name, kind: 'other', startsOn, endsOn });

      it('has the stages that touch the weeks of the period, oldest first, with their real dates and no note', async () => {
        const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
        await stage('Etapa C', '2026-12-20', '2026-12-20'); // its only day is the last day of the period
        await stage('Etapa A', '2026-08-03', FIRST_WEEK); // its last day is the first day of the period
        await stage('Etapa B', '2026-10-05', '2026-11-01');
        await stage('Etapa futura', '2027-01-04', null);
        await stage('Etapa ajena', '2026-10-01', null, other);
        await db.query(`UPDATE stages SET note = 'Nota inventada' WHERE name = 'Etapa B'`);
        expect((await body()).stages).toEqual([
          named('Etapa A', '2026-08-03', FIRST_WEEK),
          named('Etapa B', '2026-10-05', '2026-11-01'),
          named('Etapa C', '2026-12-20', '2026-12-20'),
        ]);
      });

      it('leaves out one that ends the day before the period and one that starts after it', async () => {
        await stage('Etapa antes', '2026-06-01', '2026-09-20');
        await stage('Etapa futura', '2026-12-21', null);
        expect((await body()).stages).toEqual([]);
      });

      it('has an open stage that started before the period', async () => {
        await stage('Etapa A', '2026-01-05', null);
        expect((await body({ key: '30d', compare: false })).stages).toEqual([named('Etapa A', '2026-01-05', null)]);
      });

      it('has none in 7d, or in a period without a complete week', async () => {
        await stage('Etapa A', '2025-12-01', null);
        expect((await body({ key: '7d', compare: false })).stages).toEqual([]);
        expect((await body({ key: 'ytd', compare: false }, new Date('2026-01-04T18:00:00Z'))).stages).toEqual([]);
        expect((await body({ key: '90d', compare: false })).stages).toHaveLength(1);
      });

      it('answers them over HTTP', async () => {
        await stage('Etapa A', '2026-10-05', null);
        const res = await (await login()).get('/body');
        expect(res.body.stages).toEqual([named('Etapa A', '2026-10-05', null)]);
      });
    });

    it('answers 400 to a malformed period', async () => {
      const agent = await login();
      for (const query of ['period=x', 'compare=yes', 'period=7d&period=30d', 'period=30d&from=2026-01-01']) {
        const res = await agent.get(`/body?${query}`);
        expect(res.status).toBe(400);
        expect(res.body.error).toBe('INVALID_PERIOD');
      }
    });

    it('custom takes the complete weeks inside its dates, against as many before', async () => {
      for (let week = 0; week < 13; week++) await day(addDays(FIRST_WEEK, 7 * week), 80 + week);
      const query = { key: 'custom' as const, compare: true, from: '2026-11-04', to: '2026-12-16' };
      const { period, comparison, weight } = await body(query);
      const now = { from: '2026-11-09', to: '2026-12-13' };
      const before = { from: '2026-10-05', to: '2026-11-08' };
      expect(period).toEqual({ key: 'custom', range: now, firstDay: FIRST_WEEK });
      expect(weight.series?.points).toHaveLength(5);
      expect(comparison).toEqual({ kind: 'average', beforeRange: before, nowRange: now });
      expect(weight.comparison).toEqual({ status: 'ok', before: 84, now: 89, change: 5, beforeRange: before, nowRange: now });
    });

    it('custom of one day is that day, against the day before', async () => {
      await day('2026-12-15', 81);
      await day('2026-12-16', 80);
      const only = { from: '2026-12-16', to: '2026-12-16' };
      const before = { from: '2026-12-15', to: '2026-12-15' };
      expect(await body({ key: 'custom', compare: true, ...only })).toMatchObject({
        asOf: '2026-12-22',
        period: { key: 'custom', unit: 'day', range: only },
        comparison: { kind: 'average', beforeRange: before, nowRange: only },
        weight: { average: 80, daysWithData: 1, comparison: { status: 'ok', before: 81, now: 80, change: -1 } },
        bodyFat: { average: null, daysWithData: 0, latest: null, change: null },
      });
    });

    it('reads custom over HTTP, and refuses its bad dates', async () => {
      const agent = await login();
      const ok = await agent.get('/body').query({ period: 'custom', from: '2026-11-04', to: '2026-12-16', compare: 'previous' });
      expect([ok.status, ok.body.period.key]).toEqual([200, 'custom']);
      // Today is 2026-12-23 in Mexico City; the tests run on their own date, so only bad shapes are asked here.
      for (const query of ['period=custom', 'period=custom&from=2026-11-04', 'period=custom&from=2026-02-30&to=2026-03-04', 'period=custom&from=2026-13-45&to=2026-12-16', 'period=custom&from=2026-12-16&to=2026-11-04']) {
        const res = await agent.get(`/body?${query}`);
        expect([query, res.status, res.body.error]).toEqual([query, 400, 'INVALID_PERIOD']);
      }
    });
  });
});
