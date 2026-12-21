import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { addDays } from '../common/local-day';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import { activityBars, goalCount } from '../rules/activity-bars';
import { compareDays, comparisonOf, DAY_METRICS, scopeOf, type Scope } from '../rules/comparison';
import { movingAverage7 } from '../rules/moving-average';
import { type DayRange, type PeriodQuery, resolvePeriod } from '../rules/period';
import type { DayValue } from '../rules/weekly';
import { UserSettingsRepository } from '../settings/user-settings.repository';
import type { ActivityBarDto, ActivityComparisonsDto, ActivityDayDto, ActivityDto, FitnessMonthDto } from './activity.dto';
import { firstDay } from './first-day';
import { DEFAULT_PERIOD } from './period-query';
import type { GapDto, SeriesDto } from './series.dto';

interface DailyRow {
  day: string;
  activeKcal: number | null;
  basalKcal: number | null;
  totalKcal: number | null;
  steps: number | null;
  exerciseMin: number | null;
  sleepMin: number | null;
  vo2max: number | null;
  restingHr: number | null;
  hrvSdnn: number | null;
}

/** The metrics of the comparison, all of them columns of the rows read. */
const COMPARED = ['totalKcal', 'steps', 'sleepMin', 'vo2max', 'restingHr', 'hrvSdnn'] as const satisfies (keyof typeof DAY_METRICS)[];
// The first moving average also needs the 6 days before it.
const AVERAGE_DAYS_BEFORE = 6;
const TABLE_DAYS = 14;
const FITNESS_MONTHS = 12;

const WATCH = { label: 'Sin datos del reloj', one: 'día', many: 'días' };
const SLEEP = { label: 'Sin datos de sueño', one: 'noche', many: 'noches' };

@Injectable()
export class ActivityService {
  constructor(
    private readonly db: DataSource,
    private readonly settings: UserSettingsRepository,
  ) {}

  async activity(userId: string, query: PeriodQuery = DEFAULT_PERIOD, now = new Date()): Promise<ActivityDto> {
    const asOf = yesterdayInMexicoCity(now);
    const [first, fitnessMonthly, { stepsGoal, sleepGoalMin }] = await Promise.all([
      firstDay(this.db, userId, 'activity', asOf),
      this.fitnessMonthly(userId, asOf),
      this.settings.get(userId),
    ]);
    const period = resolvePeriod(query, asOf, first);
    const scope = query.compare ? scopeOf(period) : null;
    const days = await this.days(userId, { from: firstDayRead(period.days, scope, asOf), to: asOf });
    const shown = period.days;
    const daily = (metric: Exclude<keyof DailyRow, 'day'>): DayValue[] =>
      days.map((row) => ({ day: row.day, value: row[metric] }));
    // The days are read up to asOf for the table of 14 days; a period of two dates can end before it.
    const inPeriod = (values: DayValue[]) => values.filter(({ day }) => day >= shown.from && day <= shown.to);
    const bars = (values: DayValue[]): ActivityBarDto[] =>
      activityBars(inPeriod(values), period.key === '90d').map((bar) => ({ ...bar, value: rounded(bar.value) }));
    const comparisons = scope && compareAll(days, scope);
    return {
      asOf,
      period: { key: period.key, range: shown, firstDay: first },
      comparison: scope && comparisons && comparisonOf(scope, Object.values(comparisons)),
      comparisons,
      activeKcal: series(inPeriod(daily('activeKcal')), WATCH),
      activeKcalBars: bars(daily('activeKcal')),
      totalKcalAvg7: series(inPeriod(movingAverage7(daily('totalKcal')))),
      steps: series(inPeriod(daily('steps')), WATCH),
      stepsBars: bars(daily('steps')),
      stepsAvg7: series(inPeriod(movingAverage7(daily('steps')))),
      stepsGoal,
      stepsGoalDays: goalCount(inPeriod(daily('steps')), stepsGoal),
      sleep: series(inPeriod(daily('sleepMin')), SLEEP),
      sleepBars: bars(daily('sleepMin')),
      sleepAvg7: series(inPeriod(movingAverage7(daily('sleepMin')))),
      sleepGoalMin,
      sleepGoalNights: goalCount(inPeriod(daily('sleepMin')), sleepGoalMin),
      fitnessMonthly,
      last14: days.slice(-TABLE_DAYS).map(tableDay),
    };
  }

  /** One row per day, with data or not. */
  private days(userId: string, { from, to }: DayRange): Promise<DailyRow[]> {
    return this.db.query<DailyRow[]>(
      `SELECT d.day::text, s.active_kcal::float8 AS "activeKcal", s.basal_kcal::float8 AS "basalKcal",
              s.total_kcal::float8 AS "totalKcal", s.steps, s.exercise_min AS "exerciseMin", s.sleep_min AS "sleepMin",
              s.vo2max::float8 AS vo2max, s.resting_hr::float8 AS "restingHr", s.hrv_sdnn::float8 AS "hrvSdnn"
         FROM (SELECT generate_series($2::date, $3::date, interval '1 day')::date AS day) d
         LEFT JOIN daily_summary s ON s.user_id = $1 AND s.day = d.day
        ORDER BY d.day`,
      [userId, from, to],
    );
  }

  /** avg() skips nulls, so each average divides by the days that have that metric. */
  private fitnessMonthly(userId: string, asOf: string): Promise<FitnessMonthDto[]> {
    return this.db.query<FitnessMonthDto[]>(
      `SELECT to_char(m.month, 'YYYY-MM') AS month,
              round(avg(s.vo2max), 1)::float8 AS vo2max, round(avg(s.resting_hr))::float8 AS "restingHr",
              round(avg(s.hrv_sdnn))::float8 AS "hrvSdnn", round(avg(s.sleep_min))::float8 AS "sleepMin"
         FROM (SELECT date_trunc('month', $2::date::timestamp) - n * interval '1 month' AS month
                 FROM generate_series(0, $3::int - 1) n) m
         LEFT JOIN daily_summary s
           ON s.user_id = $1 AND s.day >= m.month AND s.day < m.month + interval '1 month' AND s.day <= $2::date
        GROUP BY m.month
        ORDER BY m.month`,
      [userId, asOf, FITNESS_MONTHS],
    );
  }
}

/**
 * The days that are read: those of the period with the 6 before them for the first average, the 14 of
 * the table, and the previous period. First against last needs nothing more: its weeks are inside the period.
 */
function firstDayRead(days: DayRange, scope: Scope | null, asOf: string): string {
  const starts = [addDays(days.from, -AVERAGE_DAYS_BEFORE), addDays(asOf, 1 - TABLE_DAYS)];
  if (scope?.kind === 'average' && scope.before !== null) starts.push(scope.before.from);
  return starts.sort()[0];
}

function compareAll(days: DailyRow[], scope: Scope): ActivityComparisonsDto {
  const entries = COMPARED.map((metric) => [
    metric,
    compareDays(days.map((row) => ({ day: row.day, value: row[metric] })), metric, scope),
  ]);
  return Object.fromEntries(entries) as ActivityComparisonsDto;
}

/** Days in the shape of every chart. With a `missing` text, each run of nulls gets a name. */
function series(shown: DayValue[], missing?: typeof WATCH): SeriesDto {
  return {
    range: { from: shown[0].day, to: shown[shown.length - 1].day },
    points: shown.map(({ day, value }) => ({ date: day, value: rounded(value) })),
    gaps: missing ? gapsOf(shown, missing) : [],
  };
}

function gapsOf(days: DayValue[], { label, one, many }: typeof WATCH): GapDto[] {
  const runs: { from: string; to: string; count: number }[] = [];
  for (const { day, value } of days) {
    if (value !== null) continue;
    const last = runs.at(-1);
    if (last && addDays(last.to, 1) === day) {
      last.to = day;
      last.count++;
    } else runs.push({ from: day, to: day, count: 1 });
  }
  return runs.map(({ from, to, count }) => ({
    from,
    to,
    kind: 'no_watch_data',
    label: `${label}, ${count} ${count === 1 ? one : many}`,
  }));
}

/** The total is the sum of the two rounded figures, so the row always adds up on screen. */
function tableDay({ day, activeKcal, basalKcal, steps, exerciseMin, sleepMin }: DailyRow): ActivityDayDto {
  const active = rounded(activeKcal);
  const basal = rounded(basalKcal);
  return {
    day,
    activeKcal: active,
    basalKcal: basal,
    totalKcal: active === null || basal === null ? null : active + basal,
    steps,
    exerciseMin,
    sleepMin,
  };
}

function rounded(value: number | null): number | null {
  return value === null ? null : Math.round(value);
}
