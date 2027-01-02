import { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { DailyRepository } from '../src/daily/daily.repository';
import type { BodyMeasurementRow, DailyMetric, HealthWorkoutRow } from '../src/health-data/health-rows';
import { HealthRepository } from '../src/health-data/health.repository';
import { mapWorkout } from '../src/hevy/hevy-mapper';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { deleteUsers } from './support/app';

// Made-up values. "Now" is 2026-12-21 23:30 in Mexico City, already the 22nd in UTC: today is the 21st.
const NOW = new Date('2026-12-22T05:30:00Z');
const DAY = '2026-12-20';
const TODAY = '2026-12-21';
const EMPTY = {
  weight_kg: null, body_fat_pct: null, lean_mass_kg: null, active_kcal: null, basal_kcal: null, total_kcal: null,
  steps: null, exercise_min: null, sleep_min: null, resting_hr: null, hrv_sdnn: null, vo2max: null,
  workouts: 0, strength_sessions: 0, has_watch_data: false,
};

describe('rebuildDays', () => {
  let app: INestApplicationContext;
  let db: DataSource;
  let health: HealthRepository;
  let daily: DailyRepository;
  let workouts: WorkoutsRepository;
  let userId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = await moduleRef.init();
    db = app.get(DataSource);
    health = app.get(HealthRepository);
    daily = app.get(DailyRepository);
    workouts = app.get(WorkoutsRepository);
  });

  beforeEach(async () => {
    await deleteUsers(db);
    userId = (await app.get(UsersService).create('user@example.com', 'correct horse battery')).id;
  });

  afterAll(async () => {
    await app.close();
  });

  const rebuild = (from = DAY, to = DAY) => daily.rebuildDays(userId, from, to, NOW);
  const values = (day: string, metrics: Partial<Record<DailyMetric, number>>) =>
    health.upsertDailyValues(
      userId,
      'hae_aggregate',
      Object.entries(metrics).map(([metric, value]) => ({ day, metric: metric as DailyMetric, value })),
      null,
    );
  /** `local` is a Mexico City wall time on DAY. */
  const measure = (metric: BodyMeasurementRow['metric'], local: string, value: number) =>
    health.upsertBodyMeasurements(userId, [{ metric, measuredAt: new Date(`${DAY}T${local}-06:00`), value, sourceName: 'Scale' }], null);
  const rows = () =>
    db.query(
      `SELECT day::text, weight_kg::float, body_fat_pct::float, lean_mass_kg::float, active_kcal::float, basal_kcal::float,
              total_kcal::float, steps, exercise_min, sleep_min, resting_hr::float, hrv_sdnn::float, vo2max::float,
              workouts, strength_sessions, has_watch_data
         FROM daily_summary WHERE user_id = $1 ORDER BY day`,
      [userId],
    );

  it('takes the first measurement before noon for each body metric (rule 1)', async () => {
    await measure('weight_kg', '13:00:00', 82);
    await measure('weight_kg', '09:00:00', 81);
    await measure('weight_kg', '07:10:00', 80.5);
    await measure('body_fat_pct', '07:10:00', 24.3);
    await measure('lean_mass_kg', '07:10:00', 60.9);
    await rebuild();
    expect(await rows()).toEqual([{ ...EMPTY, day: DAY, weight_kg: 80.5, body_fat_pct: 24.3, lean_mass_kg: 60.9 }]);
  });

  it.each(['12:00:00', '13:00:00'])('a day with only a %s weigh-in has no weight', async (time) => {
    await measure('weight_kg', time, 82);
    await rebuild();
    expect(await rows()).toEqual([{ ...EMPTY, day: DAY }]);
  });

  it('fills the activity and adds up the total energy', async () => {
    await values(DAY, { steps: 9000.4, active_kcal: 500.25, basal_kcal: 1700.5, exercise_min: 45, hrv_sdnn: 40 });
    await rebuild();
    expect(await rows()).toEqual([
      { ...EMPTY, day: DAY, steps: 9000, active_kcal: 500.3, basal_kcal: 1700.5, total_kcal: 2200.8, exercise_min: 45, hrv_sdnn: 40, has_watch_data: true },
    ]);
  });

  it.each([{ active_kcal: 500 }, { basal_kcal: 1700 }])('has no total when only %j arrived', async (metrics) => {
    await values(DAY, metrics);
    await rebuild();
    expect(await rows()).toEqual([{ ...EMPTY, day: DAY, ...metrics }]);
  });

  it('keeps 0 as a value, different from no data', async () => {
    await values(DAY, { exercise_min: 0 });
    await rebuild();
    expect(await rows()).toEqual([{ ...EMPTY, day: DAY, exercise_min: 0 }]);
  });

  // The iPhone counts steps too; only the watch measures the heart.
  it('steps alone do not mean the watch was worn', async () => {
    await values(DAY, { steps: 3000 });
    await rebuild();
    expect(await rows()).toEqual([{ ...EMPTY, day: DAY, steps: 3000 }]);
  });

  it('writes one row per day, empty when there is no data, up to today', async () => {
    await values('2026-12-18', { steps: 1000 });
    await values('2026-12-21', { steps: 500 });
    expect(await rebuild('2026-12-18', '2026-12-25')).toBe(4);
    expect(await rows()).toEqual([
      { ...EMPTY, day: '2026-12-18', steps: 1000 },
      { ...EMPTY, day: '2026-12-19' },
      { ...EMPTY, day: '2026-12-20' },
      { ...EMPTY, day: TODAY, steps: 500 },
    ]);
    expect(await rebuild('2026-12-22', '2026-12-22')).toBe(0);
  });

  it('replaces the days it rebuilds and leaves the others alone', async () => {
    await values('2026-12-19', { steps: 1000 });
    await values(DAY, { steps: 2000 });
    await rebuild('2026-12-19', DAY);
    await values('2026-12-19', { steps: 1111 });
    await values(DAY, { steps: 2222 });
    expect(await rebuild()).toBe(1);
    expect((await rows()).map((r: { steps: number }) => r.steps)).toEqual([1000, 2222]);
  });

  it('does not mix users', async () => {
    await values(DAY, { steps: 2000 });
    const other = (await app.get(UsersService).create('other@example.com', 'correct horse battery')).id;
    await daily.rebuildDays(other, DAY, DAY, NOW);
    expect(await rows()).toEqual([]);
    expect(await db.query('SELECT steps FROM daily_summary WHERE user_id = $1', [other])).toEqual([{ steps: null }]);
  });

  // Health Auto Export sends its three automations within two seconds.
  it('several rebuilds of the same days at once do not collide', async () => {
    await values(DAY, { steps: 2000 });
    await Promise.all(Array.from({ length: 6 }, () => rebuild('2026-12-10', DAY)));
    expect(await rows()).toHaveLength(11);
  });

  it('fills sleep by the wake-up day, and the fitness metrics', async () => {
    const night = {
      wakeDay: DAY, sleepStart: new Date('2026-12-20T05:00:00Z'), sleepEnd: new Date('2026-12-20T12:30:00Z'),
      asleepMin: 420, coreMin: 250, deepMin: 70, remMin: 100, awakeMin: 30,
    };
    await health.upsertSleepNights(userId, 'hae_aggregate', [night], null);
    await values(DAY, { resting_hr: 55, hrv_sdnn: 41.5, vo2max: 38.2 });
    await rebuild('2026-12-19', DAY);
    expect(await rows()).toEqual([
      { ...EMPTY, day: '2026-12-19' },
      { ...EMPTY, day: DAY, sleep_min: 420, resting_hr: 55, hrv_sdnn: 41.5, vo2max: 38.2, has_watch_data: true },
    ]);
  });

  describe('scale columns (rule 1 over renpho_measurements)', () => {
    /** `local` is a Mexico City wall time on `day`. */
    const scale = (metric: string, local: string, value: number, day = DAY) =>
      db.query('INSERT INTO renpho_measurements (user_id, measured_at, metric, value) VALUES ($1, $2, $3, $4)', [
        userId, new Date(`${day}T${local}-06:00`), metric, value,
      ]);
    const scaleRows = () =>
      db.query(
        'SELECT day::text, muscle_mass_kg::float, fat_mass_kg::float, visceral_fat::float FROM daily_summary WHERE user_id = $1 ORDER BY day',
        [userId],
      );

    it('takes the first muscle mass and visceral fat before noon, not the later weigh-in', async () => {
      await scale('muscle_mass_kg', '19:00:00', 49, DAY);
      await scale('visceral_fat', '19:00:00', 9.5, DAY);
      await scale('muscle_mass_kg', '09:00:00', 48.9);
      await scale('visceral_fat', '09:00:00', 8.9);
      await scale('muscle_mass_kg', '06:00:00', 48.2);
      await scale('visceral_fat', '06:00:00', 8.5);
      await rebuild();
      expect(await scaleRows()).toEqual([{ day: DAY, muscle_mass_kg: 48.2, fat_mass_kg: null, visceral_fat: 8.5 }]);
    });

    it('11:59:59 counts and 12:00:00 does not', async () => {
      await scale('muscle_mass_kg', '12:00:00', 50);
      await scale('muscle_mass_kg', '11:59:59', 48);
      await rebuild();
      expect(await scaleRows()).toEqual([{ day: DAY, muscle_mass_kg: 48, fat_mass_kg: null, visceral_fat: null }]);
    });

    it('a day with only a 12:00:00 weigh-in has null', async () => {
      await scale('muscle_mass_kg', '12:00:00', 50);
      await scale('visceral_fat', '12:00:00', 9);
      await rebuild();
      expect(await scaleRows()).toEqual([{ day: DAY, muscle_mass_kg: null, fat_mass_kg: null, visceral_fat: null }]);
    });

    // 23:30 on the 19th is already the 20th in UTC and before noon there: it must not count for either day.
    it('an evening weigh-in is excluded and does not leak into the next day', async () => {
      await scale('muscle_mass_kg', '23:30:00', 47, '2026-12-19');
      await rebuild('2026-12-19', DAY);
      expect(await scaleRows()).toEqual([
        { day: '2026-12-19', muscle_mass_kg: null, fat_mass_kg: null, visceral_fat: null },
        { day: DAY, muscle_mass_kg: null, fat_mass_kg: null, visceral_fat: null },
      ]);
    });

    it('fat mass is weight times body fat over 100, from the morning measurements', async () => {
      await measure('weight_kg', '07:00:00', 90);
      await measure('body_fat_pct', '07:00:00', 25);
      await rebuild();
      expect(await scaleRows()).toEqual([{ day: DAY, muscle_mass_kg: null, fat_mass_kg: 22.5, visceral_fat: null }]);
    });

    it.each(['weight_kg', 'body_fat_pct'] as const)('fat mass is null with only %s', async (metric) => {
      await measure(metric, '07:00:00', 80);
      await rebuild();
      expect(await scaleRows()).toEqual([{ day: DAY, muscle_mass_kg: null, fat_mass_kg: null, visceral_fat: null }]);
    });

    describe('the first weigh-in of the morning, in Health or in the CSV', () => {
      const BODY = ['weight_kg', 'body_fat_pct', 'lean_mass_kg'] as const;
      type Values = [weight: number, bodyFat: number, lean: number];
      const inHealth = async (local: string, values: Values) => {
        for (const [i, metric] of BODY.entries()) await measure(metric, local, values[i]);
      };
      const inCsv = async (local: string, values: Values) => {
        for (const [i, metric] of BODY.entries()) await scale(metric, local, values[i]);
      };
      const bodyOf = async () =>
        (await db.query(
          'SELECT weight_kg::float AS weight, body_fat_pct::float AS fat, lean_mass_kg::float AS lean, fat_mass_kg::float AS "fatMass" FROM daily_summary WHERE user_id = $1',
          [userId],
        ))[0];
      const A = { weight: 80, fat: 25, lean: 60, fatMass: 20 };

      it('a day only in the CSV has weight, body fat, lean and fat mass', async () => {
        await inCsv('07:00:05', [80, 25, 60]);
        await rebuild();
        expect(await bodyOf()).toEqual(A);
      });

      it.each([
        ['some seconds after', '07:00:05'],
        ['at the same instant', '07:00:00'],
      ])("the same weigh-in in both, in the CSV %s: Health's", async (_, local) => {
        await inCsv(local, [90, 30, 63]);
        await inHealth('07:00:00', [80, 25, 60]);
        await rebuild();
        expect(await bodyOf()).toEqual(A);
      });

      it('an earlier weigh-in only in Health wins', async () => {
        await inHealth('06:00:00', [80, 25, 60]);
        await inHealth('09:00:00', [90, 30, 63]);
        await inCsv('09:00:05', [91, 31, 64]);
        await rebuild();
        expect(await bodyOf()).toEqual(A);
      });

      it('an earlier weigh-in only in the CSV wins', async () => {
        await inCsv('06:00:00', [80, 25, 60]);
        await inHealth('09:00:00', [90, 30, 63]);
        await inCsv('09:00:05', [91, 31, 64]);
        await rebuild();
        expect(await bodyOf()).toEqual(A);
      });

      it('one from 04:00 on goes before one made after midnight, in either source', async () => {
        await inHealth('01:30:00', [90, 30, 63]);
        await inCsv('03:59:59', [91, 31, 64]);
        await inCsv('04:00:00', [80, 25, 60]);
        await inHealth('06:00:00', [92, 32, 65]);
        await rebuild();
        expect(await bodyOf()).toEqual(A);
      });

      it('one made after midnight counts when the morning has no other: the first of them', async () => {
        await inHealth('01:30:00', [80, 25, 60]);
        await inCsv('03:00:00', [90, 30, 63]);
        await inCsv('19:00:00', [91, 31, 64]);
        await rebuild();
        expect(await bodyOf()).toEqual(A);
      });

      it('one of the CSV from 12:00 on does not count', async () => {
        await inCsv('12:00:00', [90, 30, 63]);
        await inCsv('19:00:00', [91, 31, 64]);
        await rebuild();
        expect(await bodyOf()).toEqual({ weight: null, fat: null, lean: null, fatMass: null });
      });

      it('each metric is picked on its own: one missing in Health comes from the CSV', async () => {
        await measure('weight_kg', '07:00:00', 80);
        await inCsv('07:00:05', [90, 25, 60]);
        await rebuild();
        expect(await bodyOf()).toEqual(A);
      });
    });

    it('leaves the other columns as they were', async () => {
      await values(DAY, { steps: 9000 });
      await measure('weight_kg', '07:00:00', 80);
      await rebuild();
      const before = await rows();
      await scale('muscle_mass_kg', '06:00:00', 48.2);
      await scale('visceral_fat', '06:00:00', 8.5);
      await rebuild();
      expect(await rows()).toEqual(before);
    });

    it('does not mix users', async () => {
      const other = (await app.get(UsersService).create('other@example.com', 'correct horse battery')).id;
      await db.query('INSERT INTO renpho_measurements (user_id, measured_at, metric, value) VALUES ($1, $2, $3, $4)', [
        other, new Date(`${DAY}T06:00:00-06:00`), 'muscle_mass_kg', 48,
      ]);
      await rebuild();
      expect(await scaleRows()).toEqual([{ day: DAY, muscle_mass_kg: null, fat_mass_kg: null, visceral_fat: null }]);
    });
  });

  describe('workouts', () => {
    const hevy = (id: string, day: string) =>
      workouts.upsertHevyWorkout(
        userId,
        mapWorkout({
          id, title: 'Leg day', start_time: `${day}T14:00:00Z`, end_time: `${day}T15:00:00Z`,
          created_at: `${day}T15:00:00Z`, updated_at: `${day}T15:00:00Z`, exercises: [],
        }),
        null,
      );
    const fromHealth = (day: string, overrides: Partial<HealthWorkoutRow> = {}) =>
      workouts.upsertHealthWorkouts(
        userId,
        [{
          externalId: `health-${day}-${overrides.activityType}-${overrides.sourceName}`, activityType: 'strength', sourceName: 'Watch',
          startedAt: new Date(`${day}T14:00:30Z`), endedAt: new Date(`${day}T15:00:00Z`),
          activeKcal: null, avgHr: null, maxHr: null, ...overrides,
        }],
        null,
      );
    const counts = async () =>
      (await rows()).map((r: { workouts: number; strength_sessions: number }) => [r.workouts, r.strength_sessions]);

    it("counts a Hevy workout once, not again for Health's copy", async () => {
      await hevy('h1', DAY);
      await fromHealth(DAY, { sourceName: 'Hevy' });
      await fromHealth(DAY, { activityType: 'walking' });
      await workouts.mergeHealthCopies(userId);
      await rebuild();
      expect(await counts()).toEqual([[2, 1]]);
    });

    it('does not count a workout deleted in Hevy', async () => {
      await hevy('h1', DAY);
      await workouts.markHevyWorkoutDeleted(userId, 'h1', NOW);
      await rebuild();
      expect(await counts()).toEqual([[0, 0]]);
    });

    it('a watch strength workout is a strength session on a day without Hevy, whatever the date', async () => {
      await fromHealth('2026-04-17');
      await fromHealth('2026-10-06');
      await rebuild('2026-04-17', '2026-04-17');
      await rebuild('2026-10-06', '2026-10-06');
      expect(await counts()).toEqual([[1, 1], [1, 1]]);
    });

    it('a watch strength workout does not add a session on a day with Hevy', async () => {
      await hevy('h1', DAY);
      await fromHealth(DAY);
      await rebuild();
      expect(await counts()).toEqual([[2, 1]]);
    });

    it('a watch strength workout counts when the Hevy workout of that day was deleted', async () => {
      await hevy('h1', DAY);
      await fromHealth(DAY);
      await workouts.markHevyWorkoutDeleted(userId, 'h1', NOW);
      await rebuild();
      expect(await counts()).toEqual([[1, 1]]);
    });

    it('cardio on the watch is a workout, never a strength session', async () => {
      await fromHealth(DAY, { activityType: 'walking' });
      await fromHealth(DAY, { activityType: 'cardio_dance' });
      await fromHealth(DAY, { activityType: 'elliptical' });
      await rebuild();
      expect(await counts()).toEqual([[3, 0]]);
    });

    it("Health's copy of a Hevy workout is never a strength session by itself", async () => {
      await fromHealth('2026-04-17', { sourceName: 'Hevy' });
      await rebuild('2026-04-17', '2026-04-17');
      expect(await counts()).toEqual([[1, 0]]);
    });
  });

  describe('rebuildAll', () => {
    it('goes from the first day with any data to today', async () => {
      await values('2026-12-19', { steps: 1000 });
      await measure('weight_kg', '07:00:00', 80);
      await workouts.upsertHealthWorkouts(userId, [{
        externalId: 'first', activityType: 'walking', sourceName: 'Watch', startedAt: new Date('2026-12-16T14:00:00Z'),
        endedAt: new Date('2026-12-16T15:00:00Z'), activeKcal: null, avgHr: null, maxHr: null,
      }], null);
      expect(await daily.rebuildAll(userId, NOW)).toBe(6);
      expect((await rows()).map((r: { day: string }) => r.day)).toEqual(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', DAY, TODAY]);
    });

    it('also clears days whose data is gone', async () => {
      await values('2026-12-18', { steps: 1000 });
      await daily.rebuildAll(userId, NOW);
      await db.query('DELETE FROM daily_metric_values');
      await daily.rebuildAll(userId, NOW);
      expect((await rows()).map((r: { steps: number | null }) => r.steps)).toEqual([null, null, null, null]);
    });

    it('starts on the day of a scale weigh-in when it is the only data', async () => {
      await db.query('INSERT INTO renpho_measurements (user_id, measured_at, metric, value) VALUES ($1, $2, $3, $4)', [
        userId, new Date('2026-12-18T06:00:00-06:00'), 'muscle_mass_kg', 48,
      ]);
      expect(await daily.rebuildAll(userId, NOW)).toBe(4);
      expect((await rows()).map((r: { day: string }) => r.day)).toEqual(['2026-12-18', '2026-12-19', DAY, TODAY]);
    });

    it("has today's morning weigh-in, not one after noon (rule 1)", async () => {
      const weighIn = (local: string, value: number) =>
        health.upsertBodyMeasurements(userId, [{ metric: 'weight_kg', measuredAt: new Date(`${TODAY}T${local}-06:00`), value, sourceName: 'Scale' }], null);
      await weighIn('12:30:00', 82);
      expect(await daily.rebuildAll(userId, NOW)).toBe(1);
      expect(await rows()).toEqual([{ ...EMPTY, day: TODAY }]);
      await weighIn('07:30:00', 80);
      await daily.rebuildAll(userId, NOW);
      expect(await rows()).toEqual([{ ...EMPTY, day: TODAY, weight_kg: 80 }]);
    });

    it('writes nothing for a user without data', async () => {
      expect(await daily.rebuildAll(userId, NOW)).toBe(0);
    });
  });
});
