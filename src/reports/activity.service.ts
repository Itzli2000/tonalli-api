import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { addDays, toLocalDay } from '../common/local-day';
import { activityBars, goalCount } from '../rules/activity-bars';
import { compareDays, comparisonOf, DAY_METRICS, scopeOf, type Scope } from '../rules/comparison';
import { movingAverage7 } from '../rules/moving-average';
import type { DayRange, PeriodQuery } from '../rules/period';
import { countedDays, goalDays } from '../rules/unfinished-day';
import { average, type DayValue, round } from '../rules/weekly';
import { UserSettingsRepository } from '../settings/user-settings.repository';
import type { ActivityAveragesDto, ActivityBarDto, ActivityComparisonsDto, ActivityDayDto, ActivityDto, FitnessMonthDto } from './activity.dto';
import { dailySeries, type MissingDays } from './daily-series';
import { DEFAULT_PERIOD } from './period-query';
import { periodDto, screenPeriod } from './screen-period';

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

const WATCH: MissingDays = { kind: 'no_watch_data', label: 'Sin datos del reloj', one: 'día', many: 'días' };
const SLEEP: MissingDays = { kind: 'no_watch_data', label: 'Sin datos de sueño', one: 'noche', many: 'noches' };

@Injectable()
export class ActivityService {
  constructor(
    private readonly db: DataSource,
    private readonly settings: UserSettingsRepository,
  ) {}

  async activity(userId: string, query: PeriodQuery = DEFAULT_PERIOD, now = new Date()): Promise<ActivityDto> {
    const resolved = await screenPeriod(this.db, userId, 'activity', query, now);
    const { yesterday, asOf, period } = resolved;
    const [fitnessMonthly, { stepsGoal, sleepGoalMin }] = await Promise.all([
      this.fitnessMonthly(userId, yesterday),
      this.settings.get(userId),
    ]);
    const scope = query.compare ? scopeOf(period) : null;
    const days = await this.days(userId, { from: firstDayRead(period.days, scope, asOf), to: asOf });
    const shown = period.days;
    const daily = (metric: Exclude<keyof DailyRow, 'day'>): DayValue[] =>
      days.map((row) => ({ day: row.day, value: row[metric] }));
    const today = toLocalDay(now);
    const counted = (metric: keyof ActivityAveragesDto) => countedDays(daily(metric), metric, today);
    const averages7 = (metric: keyof ActivityAveragesDto) => dailySeries(inPeriod(movingAverage7(counted(metric))), 0);
    /** Of the days with data of the period, rounded as the comparison does. */
    const averageOf = (metric: keyof ActivityAveragesDto) => {
      const mean = average(inPeriod(counted(metric)).flatMap(({ value }) => value ?? []));
      return mean === null ? null : round(mean, DAY_METRICS[metric].decimals);
    };
    // The days are read up to asOf for the table of 14 days; a period of two dates can end before it.
    const inPeriod = (values: DayValue[]) => values.filter(({ day }) => day >= shown.from && day <= shown.to);
    const bars = (values: DayValue[]): ActivityBarDto[] =>
      activityBars(inPeriod(values), period.key === '90d').map((bar) => ({ ...bar, value: rounded(bar.value) }));
    const comparisons = scope && compareAll(days, scope, today);
    return {
      asOf,
      period: periodDto(resolved, shown),
      comparison: scope && comparisons && comparisonOf(scope, Object.values(comparisons)),
      comparisons,
      ...(period.unit === 'day' && {
        averages: { totalKcal: averageOf('totalKcal'), steps: averageOf('steps'), sleepMin: averageOf('sleepMin') },
      }),
      activeKcal: dailySeries(inPeriod(daily('activeKcal')), 0, WATCH),
      activeKcalBars: bars(daily('activeKcal')),
      totalKcalAvg7: averages7('totalKcal'),
      steps: dailySeries(inPeriod(daily('steps')), 0, WATCH),
      stepsBars: bars(daily('steps')),
      stepsAvg7: averages7('steps'),
      stepsGoal,
      stepsGoalDays: goalCount(goalDays(inPeriod(daily('steps')), 'steps', stepsGoal, today), stepsGoal),
      sleep: dailySeries(inPeriod(daily('sleepMin')), 0, SLEEP),
      sleepBars: bars(daily('sleepMin')),
      sleepAvg7: averages7('sleepMin'),
      sleepGoalMin,
      sleepGoalNights: goalCount(goalDays(inPeriod(daily('sleepMin')), 'sleepMin', sleepGoalMin, today), sleepGoalMin),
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
  private fitnessMonthly(userId: string, yesterday: string): Promise<FitnessMonthDto[]> {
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
      [userId, yesterday, FITNESS_MONTHS],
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

function compareAll(days: DailyRow[], scope: Scope, today: string): ActivityComparisonsDto {
  const entries = COMPARED.map((metric) => [
    metric,
    compareDays(countedDays(days.map((row) => ({ day: row.day, value: row[metric] })), metric, today), metric, scope),
  ]);
  return Object.fromEntries(entries) as ActivityComparisonsDto;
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
