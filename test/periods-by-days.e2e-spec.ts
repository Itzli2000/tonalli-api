import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { addDays } from '../src/common/local-day';
import { DailyRepository } from '../src/daily/daily.repository';
import type { DailyMetric } from '../src/health-data/health-rows';
import { HealthRepository } from '../src/health-data/health.repository';
import { ActivityService } from '../src/reports/activity.service';
import { BodyService } from '../src/reports/body.service';
import { HomeService } from '../src/reports/home.service';
import { ReportService } from '../src/reports/report.service';
import { TrainingService } from '../src/reports/training.service';
import type { PeriodQuery } from '../src/rules/period';
import { UserSettingsRepository } from '../src/settings/user-settings.repository';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { healthWorkout, hevyWorkout, template } from './fixtures/workouts';
import { createTestApp, deleteUsers } from './support/app';

// Made-up values. "Now" is Saturday 2027-01-02 at noon in Mexico City: its week is not over, and 7 days cross the year.
const NOW = new Date('2027-01-02T18:00:00Z');
const TODAY = '2027-01-02';
const WEEK = { from: '2026-12-27', to: TODAY };
const WEEK_BEFORE = { from: '2026-12-20', to: '2026-12-26' };
const MONTH = { from: '2026-12-04', to: TODAY };

/** From the clean tables to the four routes, as after an ingestion. */
describe('periods by days', () => {
  let app: INestApplication;
  let db: DataSource;
  let userId: string;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
  });

  beforeEach(async () => {
    await deleteUsers(db);
    await db.query('DELETE FROM exercise_templates');
    userId = (await app.get(UsersService).create('user@example.com', 'correct horse battery')).id;
  });

  afterAll(async () => {
    await app.close();
  });

  const rebuild = (now = NOW) => app.get(DailyRepository).rebuildAll(userId, now);
  const weigh = (day: string, value: number, local = '07:00:00') =>
    app.get(HealthRepository).upsertBodyMeasurements(
      userId, [{ metric: 'weight_kg', measuredAt: new Date(`${day}T${local}-06:00`), value, sourceName: 'Scale' }], null,
    );
  const measure = (day: string, metrics: Partial<Record<DailyMetric, number>>) =>
    app.get(HealthRepository).upsertDailyValues(
      userId, 'hae_aggregate', Object.entries(metrics).map(([metric, value]) => ({ day, metric: metric as DailyMetric, value })), null,
    );
  const eachDay = async (from: string, to: string, run: (day: string) => Promise<unknown>) => {
    for (let day = from; day <= to; day = addDays(day, 1)) await run(day);
  };
  const lift = (day: string, count: number) =>
    app.get(WorkoutsRepository).upsertHevyWorkout(
      userId, hevyWorkout(`lift-${day}`, `${day}T14:00:00Z`, [{ templateId: 'press', sets: Array.from({ length: count }, () => ({ setType: 'normal' as const })) }]), null,
    );
  const body = (query: PeriodQuery) => app.get(BodyService).body(userId, query, NOW);
  const activity = (query: PeriodQuery) => app.get(ActivityService).activity(userId, query, NOW);
  const training = (query: PeriodQuery) => app.get(TrainingService).training(userId, query, NOW);
  const report = (query: PeriodQuery) => app.get(ReportService).byPeriod(userId, { ...query, compare: false }, NOW);
  const D7: PeriodQuery = { key: '7d', compare: true };
  const D30: PeriodQuery = { key: '30d', compare: true };

  it("shows today's weigh-in in 7d, and not one after noon", async () => {
    await weigh(TODAY, 80);
    await weigh('2027-01-01', 95, '20:00:00');
    await rebuild();
    const { weight, asOf } = await body(D7);
    expect(asOf).toBe(TODAY);
    expect(weight).toMatchObject({ latest: { value: 80, day: TODAY }, average: 80, daysWithData: 1, comparison: { status: 'no_data_to_compare' } });
    expect(weight.series?.points.at(-1)).toEqual({ date: TODAY, value: 80 });
    expect(weight.series?.gaps).toEqual([{ from: WEEK.from, to: '2027-01-01', kind: 'no_weigh_ins', label: 'Sin pesajes, 6 días' }]);
  });

  it('divides 30 days without 2 of them by 28', async () => {
    await eachDay(MONTH.from, MONTH.to, async (day) => {
      if (day !== '2026-12-10' && day !== '2026-12-24') await weigh(day, day === TODAY ? 108 : 80);
    });
    await rebuild();
    // (27 x 80 + 108) / 28
    expect((await body({ key: '30d', compare: false })).weight).toMatchObject({ average: 81, daysWithData: 28, usualRange: { low: 80, high: 80 } });
  });

  it.each([
    ['7d', D7, WEEK, WEEK_BEFORE, 7],
    ['30d', D30, MONTH, { from: '2026-11-04', to: '2026-12-03' }, 30],
    ['custom', { key: 'custom', compare: true, from: '2026-12-15', to: '2026-12-24' }, { from: '2026-12-15', to: '2026-12-24' }, { from: '2026-12-05', to: '2026-12-14' }, 10],
  ] as const)('in %s the four routes have the same ranges and the same averages', async (_, query, now, before, days) => {
    await app.get(WorkoutsRepository).upsertTemplates([template('press', 'chest')]);
    await eachDay('2026-11-01', TODAY, async (day) => {
      const n = Number(day.slice(-2));
      if (n % 3) await weigh(day, 80 + n / 10);
      await measure(day, { steps: 7000 + 100 * n, active_kcal: 400 + n, basal_kcal: 1700, vo2max: 40 });
      if (n % 5 === 0) await lift(day, n);
    });
    await rebuild();
    const [b, a, t, r] = await Promise.all([body(query), activity(query), training(query), report(query)]);
    for (const { period, comparison } of [b, a, t]) {
      expect(period).toEqual({ key: query.key, unit: 'day', range: now, firstDay: '2026-11-01' });
      expect(comparison).toEqual({ kind: 'average', beforeRange: before, nowRange: now });
    }
    expect(r).toMatchObject({ unit: 'day', kind: 'average', before: { range: before, days, weeks: Math.floor(days / 7) }, now: { range: now, days } });
    expect(new Set([a.asOf, t.asOf, r.asOf])).toEqual(new Set([b.asOf]));
    const inReport = (key: string) => r.metrics.find((metric) => metric.key === key);
    expect(b.weight.comparison?.status).toBe('ok');
    expect([b.weight.comparison?.now, inReport('weight')?.now]).toEqual([b.weight.average, b.weight.average]);
    expect(inReport('steps')).toMatchObject({ ...a.comparisons?.steps, status: 'ok' });
    expect(inReport('totalKcal')).toMatchObject({ ...a.comparisons?.totalKcal, status: 'ok' });
    expect(inReport('sets')).toMatchObject({ status: 'ok', now: t.setsComparison?.rows[0].now });
    expect(t.muscles?.groups[0].setsPerWeek).toBe(t.setsComparison?.rows.find(({ key }) => key === 'chest')?.now);
  });

  it('shows the steps and the energy of today, and leaves them out of every average', async () => {
    await eachDay('2026-12-15', '2027-01-01', (day) => measure(day, { steps: 8000, active_kcal: 500, basal_kcal: 1700, resting_hr: 60 }));
    await measure(TODAY, { steps: 900, active_kcal: 40, basal_kcal: 600, resting_hr: 81 });
    await rebuild();
    const result = await activity(D7);
    expect(result.steps.points.at(-1)).toEqual({ date: TODAY, value: 900 });
    expect(result.stepsBars.at(-1)).toMatchObject({ from: TODAY, value: 900 });
    expect(result.last14.at(-1)).toMatchObject({ day: TODAY, steps: 900, totalKcal: 640 });
    expect(result.stepsAvg7.points.at(-1)).toEqual({ date: TODAY, value: 8000 });
    expect(result.totalKcalAvg7.points.at(-1)?.value).toBe(2200);
    expect(result.comparisons).toMatchObject({ steps: { before: 8000, now: 8000 }, totalKcal: { before: 2200, now: 2200 }, restingHr: { before: 60, now: 63 } });
    const { metrics } = await report(D7);
    expect(metrics.find(({ key }) => key === 'steps')?.now).toBe(8000);
    expect(metrics.find(({ key }) => key === 'restingHr')?.now).toBe(63);
  });

  it('averages the energy, the steps and the sleep of the period as the comparison and the report do', async () => {
    // The last 7 days walk more, so an average of 7 days is not the one of 30.
    await eachDay('2026-11-04', '2027-01-01', async (day) => {
      if (day === '2026-12-10' || day === '2026-12-24') return;
      await measure(day, { steps: day >= WEEK.from ? 12000 : 8000, active_kcal: 500, basal_kcal: 1700 });
    });
    await measure(TODAY, { steps: 900, active_kcal: 40, basal_kcal: 600 });
    await rebuild();
    await db.query('UPDATE daily_summary SET sleep_min = CASE WHEN day = $1 THEN 336 ELSE 420 END', [TODAY]);
    // Steps: (6 x 12000 + 21 x 8000) / 27, without today. Sleep: (27 x 420 + 336) / 28, with it.
    const averages = { totalKcal: 2200, steps: 8889, sleepMin: 417 };
    const month = await activity(D30);
    expect(month.averages).toEqual(averages);
    expect((await activity({ key: '30d', compare: false })).averages).toEqual(averages);
    const { metrics } = await report(D30);
    for (const key of ['totalKcal', 'steps', 'sleepMin'] as const) {
      expect(month.comparisons?.[key].now).toBe(averages[key]);
      expect(metrics.find((metric) => metric.key === key)?.now).toBe(averages[key]);
    }
    const week = await activity(D7);
    expect(week.averages).toEqual({ totalKcal: 2200, steps: 12000, sleepMin: 408 });
    expect(week.stepsAvg7.points.at(-1)?.value).toBe(12000);
    expect(week.sleepAvg7.points.at(-1)?.value).toBe(408);
    expect(await activity({ key: '90d', compare: true })).not.toHaveProperty('averages');
  });

  it('counts today in the steps goal only once it is reached', async () => {
    await app.get(UserSettingsRepository).update(userId, { stepsGoal: 8000 });
    await measure('2026-12-31', { steps: 8500 });
    await measure('2027-01-01', { steps: 3000 });
    await measure(TODAY, { steps: 7999 });
    await rebuild();
    expect((await activity(D7)).stepsGoalDays).toEqual({ reached: 1, withData: 2 });
    await measure(TODAY, { steps: 8000 });
    await rebuild();
    expect((await activity(D7)).stepsGoalDays).toEqual({ reached: 2, withData: 3 });
  });

  it('has the same monthly cards in 7d, 30d and 90d: they end yesterday', async () => {
    await app.get(WorkoutsRepository).upsertTemplates([template('press', 'chest')]);
    await eachDay('2026-11-20', '2027-01-01', (day) => measure(day, { resting_hr: 60, vo2max: 40 }));
    await lift('2027-01-01', 3);
    await measure(TODAY, { resting_hr: 90, vo2max: 20 });
    await lift(TODAY, 3);
    await rebuild();
    const cards = async (key: '7d' | '30d' | '90d') => ({
      fitness: (await activity({ key, compare: false })).fitnessMonthly,
      months: (await training({ key, compare: false })).months,
    });
    const by90 = await cards('90d');
    expect(by90.fitness.at(-1)).toMatchObject({ month: '2027-01', restingHr: 60, vo2max: 40 });
    expect(by90.months.at(-1)).toMatchObject({ month: '2027-01', strength: 1 });
    expect(await cards('7d')).toEqual(by90);
    expect(await cards('30d')).toEqual(by90);
  });

  it('turns the workouts and the sets of the days into a figure per week', async () => {
    await app.get(WorkoutsRepository).upsertTemplates([template('press', 'chest')]);
    await lift('2026-12-16', 5);
    await lift('2026-12-30', 6);
    await lift(TODAY, 4);
    await app.get(WorkoutsRepository).upsertHealthWorkouts(userId, [healthWorkout('run', '2026-12-31T18:00:00Z', { activityType: 'running' })], null);
    await rebuild();
    const week = await training(D7);
    expect(week.muscles).toMatchObject({ weeks: 1, days: 7, groups: expect.arrayContaining([{ group: 'chest', setsPerWeek: 10 }]) });
    expect(week.workoutsComparison?.rows).toEqual([
      { key: 'strength', before: 0, now: 2, change: 2 },
      { key: 'cardio', before: 0, now: 1, change: 1 },
      { key: 'other', before: 0, now: 0, change: 0 },
    ]);
    // The history starts on December 16: 18 of the 30 days, and none before. 15 sets / 18 x 7.
    const month = await training(D30);
    expect(month.muscles).toMatchObject({ weeks: 2, days: 18, groups: expect.arrayContaining([{ group: 'chest', setsPerWeek: 5.8 }]) });
    expect(month.setsComparison).toMatchObject({ status: 'no_data_to_compare', rows: [] });
  });

  it('answers without data, and says how many days', async () => {
    expect((await activity(D7)).averages).toEqual({ totalKcal: null, steps: null, sleepMin: null });
    const { weight } = await body(D7);
    expect(weight).toMatchObject({ latest: null, average: null, daysWithData: 0, usualRange: null });
    expect(weight.series?.gaps).toEqual([{ ...WEEK, kind: 'no_weigh_ins', label: 'Sin pesajes, 7 días' }]);
    expect(await training(D7)).toMatchObject({ period: { range: WEEK, firstDay: null }, muscles: null });
    expect((await report(D7)).metrics.every(({ status }) => status === 'no_data_to_compare')).toBe(true);
  });

  it('works with a table built yesterday: today has no data yet', async () => {
    await app.get(WorkoutsRepository).upsertTemplates([template('press', 'chest')]);
    await eachDay('2026-12-15', '2027-01-01', (day) => weigh(day, 80).then(() => measure(day, { steps: 8000 })));
    await lift('2026-12-30', 7);
    await rebuild(new Date('2027-01-01T18:00:00Z'));
    const [b, a, t] = await Promise.all([body(D7), activity(D7), training(D7)]);
    expect(b.weight).toMatchObject({ average: 80, daysWithData: 6 });
    expect(b.weight.series?.points.at(-1)).toEqual({ date: TODAY, value: null });
    expect(a.last14.at(-1)).toMatchObject({ day: TODAY, steps: null });
    // Today is a day of rest until a workout arrives: one session in 7 days.
    expect(t.workoutsComparison?.rows[0]).toEqual({ key: 'strength', before: 0, now: 1, change: 1 });
  });

  it('the row of today changes nothing in Inicio, the alert, the periods by weeks or the stages', async () => {
    await app.get(UserSettingsRepository).update(userId, { weightLimitKg: 75 });
    await app.get(WorkoutsRepository).upsertTemplates([template('press', 'chest')]);
    await db.query(`INSERT INTO stages (user_id, name, kind, starts_on) VALUES ($1, 'Etapa A', 'other', '2026-11-02')`, [userId]);
    const [{ id: stage }] = await db.query('SELECT id FROM stages WHERE user_id = $1', [userId]);
    await eachDay('2026-10-01', '2027-01-01', (day) => weigh(day, 80).then(() => measure(day, { steps: 8000, active_kcal: 500, basal_kcal: 1700, vo2max: 40 })));
    await lift('2026-12-22', 3);
    // One instant for both reads: the state of the sources depends on it.
    const read = async () => ({
      home: await app.get(HomeService).home(userId, NOW),
      stages: await app.get(ReportService).byStages(userId, stage, 'first_week', NOW),
      periods: await Promise.all(
        (['90d', 'ytd', 'all'] as const).map(async (key) => {
          const query = { key, compare: true };
          return [await body(query), await activity(query), await training(query), await report(query)];
        }),
      ),
    });
    await rebuild(new Date('2027-01-01T18:00:00Z'));
    const before = await read();
    expect(before.home.weightAlert).not.toBeNull();
    await weigh(TODAY, 120);
    await measure(TODAY, { steps: 99, active_kcal: 1, basal_kcal: 1, vo2max: 20 });
    await lift(TODAY, 30);
    await rebuild();
    expect(await read()).toEqual(before);
  });
});
