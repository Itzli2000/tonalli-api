import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { addDays } from '../src/common/local-day';
import { DailyRepository } from '../src/daily/daily.repository';
import { ActivityService } from '../src/reports/activity.service';
import { BodyService } from '../src/reports/body.service';
import { ReportService } from '../src/reports/report.service';
import { TrainingService } from '../src/reports/training.service';
import type { MetricComparison, RowsComparison } from '../src/rules/comparison';
import { PERIOD_KEYS, type PeriodQuery } from '../src/rules/period';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { hevyWorkout, template } from './fixtures/workouts';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };

// Made-up values. "Now" is Wednesday 2026-12-23 23:30 in Mexico City, so the last day is Tuesday the
// 22nd and the last complete week goes from the 14th to the 20th.
const NOW = new Date('2026-12-24T05:30:00Z');
const METRIC_KEYS = ['weight', 'bodyFat', 'muscleMass', 'fatMass', 'visceralFat', 'steps', 'totalKcal', 'sleepMin', 'vo2max', 'restingHr', 'hrvSdnn', 'strengthSessions', 'sets'];
const NO_DATA = { status: 'no_data_to_compare', before: null, now: null, change: null };

describe('GET /report by period', () => {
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
    await db.query('DELETE FROM exercise_templates');
    userId = (await app.get(UsersService).create(EMAIL, PASSWORD)).id;
  });

  afterAll(async () => {
    await app.close();
  });

  const login = async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/login').set({ ...WEB, 'X-Real-IP': '198.51.100.208' }).send({ email: EMAIL, password: PASSWORD });
    return agent;
  };

  /**
   * A made-up history from 2025-10-06 to 2026-12-22, with a row every day. Each metric starts on its own
   * day and has gaps: some weeks without it, and some days of the week without it.
   */
  const seedHistory = async () => {
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const rows: unknown[][] = [];
    for (let day = '2025-10-06'; day <= '2026-12-22'; day = addDays(day, 1)) {
      const r = next();
      const n = Date.parse(day) / 86_400_000;
      const on = (start: string, everyWeeks: number, chance: number) =>
        day >= start && Math.floor(n / 7) % everyWeeks !== 0 && r < chance;
      rows.push([
        day,
        on('2025-11-03', 5, 0.4) ? 90 - n / 400 + r : null,
        on('2026-02-11', 4, 0.2) ? 26 + r : null,
        on('2025-10-08', 9, 0.8) ? Math.round(6000 + 5000 * r) : null,
        on('2025-10-20', 7, 0.7) ? Math.round(2300 + 500 * r) : null,
        on('2025-12-01', 6, 0.75) ? Math.round(380 + 90 * r) : null,
        on('2026-01-07', 3, 0.15) ? 38 + r : null,
        on('2025-10-08', 8, 0.65) ? Math.round(55 + 8 * r) : null,
        on('2026-03-02', 10, 0.6) ? Math.round(40 + 20 * r) : null,
        day >= '2025-10-13' && r > 0.7 ? 1 : 0,
      ]);
    }
    for (const row of rows) {
      await db.query(
        `INSERT INTO daily_summary (user_id, day, weight_kg, body_fat_pct, steps, total_kcal, sleep_min, vo2max, resting_hr, hrv_sdnn, strength_sessions)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [userId, ...row],
      );
    }
    const workouts = app.get(WorkoutsRepository);
    await workouts.upsertTemplates([template('press', 'chest', { secondaryMuscles: ['triceps'] }), template('squat', 'quadriceps')]);
    const sets = (count: number) => Array.from({ length: count }, () => ({ setType: 'normal' as const }));
    const days = ['2026-02-17', '2026-03-03', '2026-05-12', '2026-06-30', '2026-09-08', '2026-11-17', '2026-12-08', '2026-12-15'];
    for (const [i, day] of days.entries()) {
      await workouts.upsertHevyWorkout(userId, hevyWorkout(`w${i}`, `${day}T14:00:00Z`, [{ templateId: i % 2 ? 'press' : 'squat', sets: sets(2 + i) }]), null);
    }
  };

  const fromRow = (comparison: RowsComparison<string>, key: string) => {
    const { status, beforeRange, nowRange, rows } = comparison;
    const row = rows.find((r) => r.key === key);
    return { status, beforeRange, nowRange, before: row?.before ?? null, now: row?.now ?? null, change: row?.change ?? null };
  };

  const QUERIES: PeriodQuery[] = [
    ...PERIOD_KEYS.flatMap((key) => (key === 'custom' ? [] : [{ key, compare: true }])),
    // From a Wednesday to a Wednesday.
    { key: 'custom', compare: true, from: '2026-09-02', to: '2026-12-16' },
  ];

  it.each(QUERIES)('in $key has the same 13 figures as Cuerpo, Actividad and Entrenos, ranges included', async (query) => {
    await seedHistory();
    const [report, body, activity, training] = await Promise.all([
      app.get(ReportService).byPeriod(userId, { ...query, compare: false }, NOW),
      app.get(BodyService).body(userId, query, NOW),
      app.get(ActivityService).activity(userId, query, NOW),
      app.get(TrainingService).training(userId, query, NOW),
    ]);
    const screens: Record<string, MetricComparison> = {
      weight: body.weight.comparison!,
      bodyFat: body.bodyFat.comparison!,
      muscleMass: body.composition.muscleMass.comparison!,
      fatMass: body.composition.fatMass.comparison!,
      // No screen shows visceral fat; this history has none, so it answers as muscle mass without data.
      visceralFat: body.composition.muscleMass.comparison!,
      ...activity.comparisons!,
      strengthSessions: fromRow(training.workoutsComparison!, 'strength'),
      sets: fromRow(training.setsComparison!, 'all'),
    };
    expect(report.metrics.map((metric) => metric.key)).toEqual(METRIC_KEYS);
    for (const { key: metric, ...figures } of report.metrics) expect({ metric, ...figures }).toEqual({ metric, ...screens[metric], startEnd: null });
    // The history makes every metric compare in some period, so the test is not only about nulls.
    expect(report.metrics.filter(({ status }) => status === 'ok').length).toBeGreaterThan(5);
  });

  it('in 90d says the two ranges and their weeks', async () => {
    await seedHistory();
    const report = await app.get(ReportService).byPeriod(userId, { key: '90d', compare: false }, NOW);
    expect(report).toMatchObject({
      asOf: '2026-12-22',
      kind: 'average',
      before: { range: { from: '2026-06-22', to: '2026-09-20' }, weeks: 13, stage: null },
      now: { range: { from: '2026-09-21', to: '2026-12-20' }, weeks: 13, stage: null },
    });
  });

  it('in all compares the first week with data with the last one, one week on each side', async () => {
    await seedHistory();
    const report = await app.get(ReportService).byPeriod(userId, { key: 'all', compare: false }, NOW);
    expect(report).toMatchObject({
      kind: 'first_last',
      before: { range: { from: '2025-10-06', to: '2025-10-12' }, weeks: 1, stage: null },
      now: { range: { from: '2026-12-14', to: '2026-12-20' }, weeks: 1, stage: null },
    });
  });

  it('answers the 13 metrics, in order, as no_data_to_compare for a user without data', async () => {
    const res = await (await login()).get('/report?period=30d');
    expect(res.status).toBe(200);
    expect(res.body.metrics).toEqual(METRIC_KEYS.map((key) => ({ key, ...NO_DATA, beforeRange: expect.any(Object), nowRange: expect.any(Object), startEnd: null })));
    expect(res.body).toMatchObject({ kind: 'average', before: { weeks: 4, stage: null }, now: { weeks: 4, stage: null } });
  });

  it('in ytd without a complete week has range null and 0 weeks', async () => {
    const report = await app.get(ReportService).byPeriod(userId, { key: 'ytd', compare: false }, new Date('2026-01-04T18:00:00Z'));
    expect(report).toMatchObject({
      asOf: '2026-01-03',
      kind: 'first_last',
      before: { range: null, weeks: 0, stage: null },
      now: { range: null, weeks: 0, stage: null },
    });
    expect(report.metrics.every((metric) => metric.status === 'no_data_to_compare')).toBe(true);
  });

  it('answers 400 INVALID_PERIOD to compare and to an unknown period', async () => {
    const agent = await login();
    for (const query of ['compare=previous', 'compare=none', 'period=x', 'period=7d&period=30d']) {
      const res = await agent.get(`/report?${query}`);
      expect([query, res.status, res.body.error]).toEqual([query, 400, 'INVALID_PERIOD']);
    }
  });

  it('answers 401 without a session', async () => {
    expect((await request(app.getHttpServer()).get('/report')).status).toBe(401);
  });

  describe('by stages', () => {
    const stage = async (name: string, startsOn: string, endsOn: string | null, user = userId): Promise<string> => {
      const [row] = await db.query(
        `INSERT INTO stages (user_id, name, kind, starts_on, ends_on) VALUES ($1, $2, 'other', $3, $4) RETURNING id`,
        [user, name, startsOn, endsOn],
      );
      return row.id;
    };
    const summary = (id: string, name: string, startsOn: string, endsOn: string | null) => ({ id, name, kind: 'other', startsOn, endsOn });
    const byStages = (stageId: string, against: string) => app.get(ReportService).byStages(userId, stageId, against, NOW);

    it('two stages over the weeks of 90d and the 13 before give the figures of the period', async () => {
      await seedHistory();
      const before = await stage('Etapa A', '2026-06-22', '2026-09-20');
      const now = await stage('Etapa B', '2026-09-21', null);
      const [period, stages] = await Promise.all([
        app.get(ReportService).byPeriod(userId, { key: '90d', compare: false }, NOW),
        byStages(now, before),
      ]);
      // Only two stages have startEnd; its own tests are below.
      expect({ ...stages, metrics: stages.metrics.map((metric) => ({ ...metric, startEnd: null })) }).toEqual({
        ...period,
        before: { ...period.before, stage: summary(before, 'Etapa A', '2026-06-22', '2026-09-20') },
        now: { ...period.now, stage: summary(now, 'Etapa B', '2026-09-21', null) },
      });
    });

    it('takes the two stages in any order', async () => {
      await seedHistory();
      const a = await stage('Etapa A', '2026-03-02', '2026-06-07');
      const b = await stage('Etapa B', '2026-09-23', '2026-11-29');
      const [forward, backward] = await Promise.all([byStages(b, a), byStages(a, b)]);
      expect(forward).toMatchObject({
        kind: 'average',
        before: { range: { from: '2026-03-02', to: '2026-06-07' }, weeks: 14 },
        now: { range: { from: '2026-09-28', to: '2026-11-29' }, weeks: 9 },
      });
      expect([backward.before, backward.now]).toEqual([forward.now, forward.before]);
      for (const [i, metric] of forward.metrics.entries()) {
        const other = backward.metrics[i];
        expect([other.before, other.now, other.beforeRange, other.nowRange]).toEqual([metric.now, metric.before, metric.nowRange, metric.beforeRange]);
      }
      expect(forward.metrics.filter(({ status }) => status === 'ok').length).toBeGreaterThan(5);
    });

    it('with first_week compares the first week with data of the stage with its last one', async () => {
      const id = await stage('Etapa A', '2026-09-23', null);
      await db.query(`INSERT INTO daily_summary (user_id, day, weight_kg) VALUES ($1, '2026-09-24', 80), ($1, '2026-10-01', 81), ($1, '2026-12-15', 78)`, [userId]);
      const report = await byStages(id, 'first_week');
      const a = summary(id, 'Etapa A', '2026-09-23', null);
      expect(report).toMatchObject({
        kind: 'first_last',
        before: { range: { from: '2026-09-28', to: '2026-10-04' }, weeks: 1, stage: a },
        now: { range: { from: '2026-12-14', to: '2026-12-20' }, weeks: 1, stage: a },
      });
      expect(report.metrics[0]).toEqual({
        key: 'weight', status: 'ok', before: 81, now: 78, change: -3,
        beforeRange: { from: '2026-09-28', to: '2026-10-04' }, nowRange: { from: '2026-12-14', to: '2026-12-20' },
        startEnd: null,
      });
    });

    it('a stage without a complete week has 0 weeks and the thirteen metrics without data', async () => {
      await seedHistory();
      const short = await stage('Etapa corta', '2026-11-02', '2026-11-07');
      const long = await stage('Etapa larga', '2026-09-07', '2026-11-01');
      for (const report of [await byStages(short, long), await byStages(short, 'first_week')]) {
        expect(report.now).toMatchObject({ range: null, weeks: 0 });
        expect(report.metrics).toHaveLength(13);
        expect(report.metrics.every(({ status }) => status === 'no_data_to_compare')).toBe(true);
      }
    });

    it('a stage with data in only one week has no start and end, and the other stage has them', async () => {
      // Etapa A is two weeks long, so one week with data is enough to compare it.
      const a = await stage('Etapa A', '2026-09-07', '2026-09-20');
      const b = await stage('Etapa B', '2026-09-21', '2026-10-04');
      await db.query(`INSERT INTO daily_summary (user_id, day, weight_kg) VALUES ($1, '2026-09-08', 80), ($1, '2026-09-22', 79), ($1, '2026-09-29', 78)`, [userId]);
      expect((await byStages(b, a)).metrics[0]).toMatchObject({ status: 'ok', startEnd: { before: null, now: { start: 79, end: 78 } } });
      expect((await byStages(a, b)).metrics[0]).toMatchObject({ status: 'ok', startEnd: { before: { start: 79, end: 78 }, now: null } });
    });

    it('startEnd is null for the metrics outside Cuerpo, even when they compare', async () => {
      await seedHistory();
      const a = await stage('Etapa A', '2026-03-02', '2026-06-07');
      const b = await stage('Etapa B', '2026-09-21', null);
      const others = (await byStages(b, a)).metrics.slice(5);
      expect(others.map(({ key }) => key)).toEqual(METRIC_KEYS.slice(5));
      expect(others.every(({ status }) => status === 'ok')).toBe(true);
      expect(others.map(({ startEnd }) => startEnd)).toEqual(Array(8).fill(null));
    });

    it('startEnd is null by period and against first_week', async () => {
      await seedHistory();
      const id = await stage('Etapa A', '2026-03-02', null);
      const reports = await Promise.all([app.get(ReportService).byPeriod(userId, { key: '90d', compare: false }, NOW), byStages(id, 'first_week')]);
      for (const report of reports) {
        expect(report.metrics[0]).toMatchObject({ key: 'weight', status: 'ok' });
        expect(report.metrics.map(({ startEnd }) => startEnd)).toEqual(Array(13).fill(null));
      }
    });

    describe('the three rows of the scale and of composition', () => {
      // Fat mass, muscle mass and visceral fat of one weigh-in each Monday of 2026, from the Monday of each step on.
      const STEPS = [
        { from: '2026-01-05', fat: 24, muscle: 50, visceral: 12 },
        { from: '2026-10-26', fat: 20, muscle: 52, visceral: 10 },
        { from: '2026-12-07', fat: 19, muscle: 53, visceral: 9 },
        { from: '2026-12-14', fat: 17, muscle: 55, visceral: 7 },
        // The week that is not over yet: it counts for nothing.
        { from: '2026-12-21', fat: 30, muscle: 40, visceral: 20 },
      ];
      const WEIGHT = 80;

      /** Raw weigh-ins, morning and evening, so the day is picked by the rebuild. The evening ones are far off. */
      const seedWeighIns = async (scaleFrom = STEPS[0].from) => {
        for (let day = STEPS[0].from; day <= '2026-12-21'; day = addDays(day, 7)) {
          const step = STEPS.findLast((s) => s.from <= day)!;
          const morning = { at: `${day}T13:00:00Z`, weight: WEIGHT, bodyFat: (step.fat / WEIGHT) * 100, muscle: step.muscle, visceral: step.visceral };
          // 21:00 in Mexico City.
          const evening = { at: `${addDays(day, 1)}T03:00:00Z`, weight: 90, bodyFat: 40, muscle: 70, visceral: 25 };
          for (const { at, weight, bodyFat, muscle, visceral } of [morning, evening]) {
            await db.query(
              `INSERT INTO body_measurements (user_id, metric, measured_at, local_day, value, source_name)
               VALUES ($1, 'weight_kg', $2, $3, $4, 'Test'), ($1, 'body_fat_pct', $2, $3, $5, 'Test')`,
              [userId, at, day, weight, bodyFat],
            );
            if (day < scaleFrom) continue;
            await db.query(
              `INSERT INTO renpho_measurements (user_id, measured_at, metric, value)
               VALUES ($1, $2, 'muscle_mass_kg', $3), ($1, $2, 'visceral_fat', $4)`,
              [userId, at, muscle, visceral],
            );
          }
        }
        await app.get(DailyRepository).rebuildAll(userId, NOW);
      };

      type Figures = [before: number, now: number, change: number];
      const rows = (report: { metrics: { key: string; status: string; before: number | null; now: number | null; change: number | null }[] }) =>
        report.metrics
          .filter(({ key }) => ['muscleMass', 'fatMass', 'visceralFat'].includes(key))
          .map(({ key, status, before, now, change }) => ({ key, status, before, now, change }));
      const figures = (muscle: Figures, fat: Figures, visceral: Figures) =>
        Object.entries({ muscleMass: muscle, fatMass: fat, visceralFat: visceral }).map(([key, [before, now, change]]) => (
          { key, status: 'ok', before, now, change }
        ));

      // From the first week with data (January 5) to the last complete one (December 14).
      const FIRST_AGAINST_LAST = figures([50, 55, 5], [24, 17, -7], [12, 7, -5]);
      const BY_HAND: Record<string, ReturnType<typeof figures>> = {
        // The week of December 7 against the week of the 14th.
        '7d': figures([53, 55, 2], [19, 17, -2], [9, 7, -2]),
        // Before, 4 weeks of the second step. Now, 2 of the second, 1 of the third and 1 of the fourth.
        '30d': figures([52, 53, 1], [20, 19, -1], [10, 9, -1]),
        // Before, the first step. Now, 13 weeks: 5 of the first, 6 of the second, 1 and 1.
        // Muscle 670 / 13, fat 276 / 13, visceral 136 / 13.
        '90d': figures([50, 51.5, 1.5], [24, 21.2, -2.8], [12, 10.5, -1.5]),
        ytd: FIRST_AGAINST_LAST,
        all: FIRST_AGAINST_LAST,
        // Before, the first step. Now, September 7 to December 13: 7 weeks of the first, 6 of the second and 1
        // of the third. Muscle 715 / 14, fat 307 / 14, visceral 153 / 14.
        custom: figures([50, 51.1, 1.1], [24, 21.9, -2.1], [12, 10.9, -1.1]),
      };

      it.each(QUERIES)('in $key has the figures computed by hand, and those of Cuerpo', async (query) => {
        await seedWeighIns();
        const [report, body] = await Promise.all([
          app.get(ReportService).byPeriod(userId, { ...query, compare: false }, NOW),
          app.get(BodyService).body(userId, query, NOW),
        ]);
        expect(rows(report)).toEqual(BY_HAND[query.key]);
        for (const key of ['muscleMass', 'fatMass'] as const) {
          expect(report.metrics.find((metric) => metric.key === key)).toEqual({ key, ...body.composition[key].comparison, startEnd: null });
        }
      });

      it('between two stages has the figures computed by hand', async () => {
        await seedWeighIns();
        const a = await stage('Etapa A', '2026-10-26', '2026-11-29');
        const b = await stage('Etapa B', '2026-11-30', null);
        // Etapa A is all of the second step. Etapa B has one week of each of the second, third and fourth.
        expect(rows(await byStages(b, a))).toEqual(figures([52, 53.3, 1.3], [20, 18.7, -1.3], [10, 8.7, -1.3]));
        expect(rows(await byStages(b, 'first_week'))).toEqual(figures([52, 55, 3], [20, 17, -3], [10, 7, -3]));
      });

      const BODY_KEYS = ['weight', 'bodyFat', 'muscleMass', 'fatMass', 'visceralFat'];

      it('between two stages, startEnd of the five Cuerpo metrics equals the report of each stage alone', async () => {
        await seedWeighIns();
        const a = await stage('Etapa A', '2026-09-07', '2026-11-29');
        const b = await stage('Etapa B', '2026-11-30', null);
        const [both, aloneA, aloneB] = await Promise.all([byStages(b, a), byStages(a, 'first_week'), byStages(b, 'first_week')]);
        const metric = (report: typeof both, key: string) => report.metrics.find((m) => m.key === key)!;
        const alone = (report: typeof both, key: string) => ({ start: metric(report, key).before, end: metric(report, key).now });
        for (const key of BODY_KEYS) {
          expect([key, metric(both, key).startEnd]).toEqual([key, { before: alone(aloneA, key), now: alone(aloneB, key) }]);
        }
        expect(metric(both, 'muscleMass').startEnd).toEqual({ before: { start: 50, end: 52 }, now: { start: 52, end: 55 } });
      });

      it('startEnd is null for a metric without data to compare', async () => {
        await seedWeighIns('2026-10-26');
        const a = await stage('Etapa A', '2026-09-07', '2026-10-25');
        const b = await stage('Etapa B', '2026-11-30', null);
        const { metrics } = await byStages(b, a);
        // The scale has no data in Etapa A, and has two weeks or more in Etapa B.
        for (const key of ['muscleMass', 'visceralFat']) {
          expect(metrics.find((m) => m.key === key)).toMatchObject({ status: 'no_data_to_compare', startEnd: null });
        }
        expect(metrics.find((m) => m.key === 'fatMass')!.startEnd).not.toBeNull();
      });

      it('without scale data in a range has no muscle mass or visceral fat to compare, and compares fat mass', async () => {
        await seedWeighIns('2026-10-26');
        const report = await app.get(ReportService).byPeriod(userId, { key: '90d', compare: false }, NOW);
        const none = { status: 'no_data_to_compare', before: null, now: null, change: null };
        expect(rows(report)).toEqual([
          { key: 'muscleMass', ...none },
          { key: 'fatMass', status: 'ok', before: 24, now: 21.2, change: -2.8 },
          { key: 'visceralFat', ...none },
        ]);
      });
    });

    describe('over HTTP', () => {
      let agent: Awaited<ReturnType<typeof login>>;
      let a: string;
      let b: string;
      beforeEach(async () => {
        agent = await login();
        a = await stage('Etapa A', '2026-06-01', '2026-08-30');
        b = await stage('Etapa B', '2026-09-07', null);
      });

      it('answers the report of two stages', async () => {
        const res = await agent.get('/report').query({ stage: b, against: a });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ before: { stage: { id: a } }, now: { stage: { id: b } } });
        expect((await agent.get('/report').query({ stage: b, against: 'first_week' })).body.kind).toBe('first_last');
      });

      it('answers 400 INVALID_PERIOD to a query that mixes or repeats', async () => {
        const queries = [
          `stage=${b}&against=${a}&period=90d`,
          `stage=${b}&against=${a}&compare=previous`,
          `stage=${b}`,
          `against=${a}`,
          `stage=${b}&against=${b}`,
          `stage=${b}&stage=${a}&against=first_week`,
          `stage=${b}&against=${a}&against=first_week`,
        ];
        for (const query of queries) {
          const res = await agent.get(`/report?${query}`);
          expect([query, res.status, res.body.error]).toEqual([query, 400, 'INVALID_PERIOD']);
        }
      });

      it('answers the same 404 for an unknown, a malformed and another user\'s stage, in both parameters', async () => {
        const other = (await app.get(UsersService).create('other@example.com', PASSWORD)).id;
        const theirs = await stage('Etapa ajena', '2026-06-01', null, other);
        for (const id of [theirs, '00000000-0000-4000-8000-000000000000', 'not-an-id']) {
          for (const query of [{ stage: id, against: a }, { stage: b, against: id }, { stage: id, against: 'first_week' }]) {
            const res = await agent.get('/report').query(query);
            expect([query, res.status, res.body]).toEqual([query, 404, { error: 'NOT_FOUND', message: 'No such stage' }]);
          }
        }
      });
    });
  });
});
