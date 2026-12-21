import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { addDays } from '../src/common/local-day';
import { ActivityService } from '../src/reports/activity.service';
import { BodyService } from '../src/reports/body.service';
import { ReportService } from '../src/reports/report.service';
import { TrainingService } from '../src/reports/training.service';
import type { MetricComparison, RowsComparison } from '../src/rules/comparison';
import { PERIOD_KEYS } from '../src/rules/period';
import { UsersService } from '../src/users/users.service';
import { WorkoutsRepository } from '../src/workouts/workouts.repository';
import { hevyWorkout, template } from './fixtures/workouts';

const EMAIL = 'user@example.com';
const PASSWORD = 'correct horse battery';
const WEB = { Origin: 'http://localhost:5173' };

// Made-up values. "Now" is Wednesday 2026-12-23 23:30 in Mexico City, so the last day is Tuesday the
// 22nd and the last complete week goes from the 14th to the 20th.
const NOW = new Date('2026-12-24T05:30:00Z');
const METRIC_KEYS = ['weight', 'bodyFat', 'steps', 'totalKcal', 'sleepMin', 'vo2max', 'restingHr', 'hrvSdnn', 'strengthSessions', 'sets'];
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

  it.each(PERIOD_KEYS)('in %s has the same 10 figures as Cuerpo, Actividad and Entrenos, ranges included', async (key) => {
    await seedHistory();
    const query = { key, compare: true };
    const [report, body, activity, training] = await Promise.all([
      app.get(ReportService).byPeriod(userId, { key, compare: false }, NOW),
      app.get(BodyService).body(userId, query, NOW),
      app.get(ActivityService).activity(userId, query, NOW),
      app.get(TrainingService).training(userId, query, NOW),
    ]);
    const screens: Record<string, MetricComparison> = {
      weight: body.weight.comparison!,
      bodyFat: body.bodyFat.comparison!,
      ...activity.comparisons!,
      strengthSessions: fromRow(training.workoutsComparison!, 'strength'),
      sets: fromRow(training.setsComparison!, 'all'),
    };
    expect(report.metrics.map((metric) => metric.key)).toEqual(METRIC_KEYS);
    for (const { key: metric, ...figures } of report.metrics) expect({ metric, ...figures }).toEqual({ metric, ...screens[metric] });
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

  it('answers the 10 metrics, in order, as no_data_to_compare for a user without data', async () => {
    const res = await (await login()).get('/report?period=30d');
    expect(res.status).toBe(200);
    expect(res.body.metrics).toEqual(METRIC_KEYS.map((key) => ({ key, ...NO_DATA, beforeRange: expect.any(Object), nowRange: expect.any(Object) })));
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
});
