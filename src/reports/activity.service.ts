import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { addDays } from '../common/local-day';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import { activityBars, goalCount } from '../rules/activity-bars';
import { movingAverage7 } from '../rules/moving-average';
import type { DayValue } from '../rules/weekly';
import { UserSettingsRepository } from '../settings/user-settings.repository';
import type { ActivityBarDto, ActivityDayDto, ActivityDto, FitnessMonthDto } from './activity.dto';
import type { GapDto, SeriesDto } from './series.dto';

interface DailyRow {
  day: string;
  activeKcal: number | null;
  basalKcal: number | null;
  totalKcal: number | null;
  steps: number | null;
  exerciseMin: number | null;
  sleepMin: number | null;
}

const SERIES_DAYS = 90;
// The first moving average also needs the 6 days before it.
const DAYS_READ = SERIES_DAYS + 6;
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

  async activity(userId: string, now = new Date()): Promise<ActivityDto> {
    const asOf = yesterdayInMexicoCity(now);
    const [days, fitnessMonthly, { stepsGoal, sleepGoalMin }] = await Promise.all([
      this.days(userId, asOf),
      this.fitnessMonthly(userId, asOf),
      this.settings.get(userId),
    ]);
    const daily = (metric: Exclude<keyof DailyRow, 'day'>): DayValue[] =>
      days.map((row) => ({ day: row.day, value: row[metric] }));
    return {
      asOf,
      activeKcal: series(daily('activeKcal'), WATCH),
      activeKcalBars: bars(daily('activeKcal')),
      totalKcalAvg7: series(movingAverage7(daily('totalKcal'))),
      steps: series(daily('steps'), WATCH),
      stepsBars: bars(daily('steps')),
      stepsAvg7: series(movingAverage7(daily('steps'))),
      stepsGoal,
      stepsGoalDays: goalCount(daily('steps').slice(-SERIES_DAYS), stepsGoal),
      sleep: series(daily('sleepMin'), SLEEP),
      sleepBars: bars(daily('sleepMin')),
      sleepAvg7: series(movingAverage7(daily('sleepMin'))),
      sleepGoalMin,
      sleepGoalNights: goalCount(daily('sleepMin').slice(-SERIES_DAYS), sleepGoalMin),
      fitnessMonthly,
      last14: days.slice(-TABLE_DAYS).map(tableDay),
    };
  }

  /** One row per day, with data or not, ending on `asOf`. */
  private days(userId: string, asOf: string): Promise<DailyRow[]> {
    return this.db.query<DailyRow[]>(
      `SELECT d.day::text, s.active_kcal::float8 AS "activeKcal", s.basal_kcal::float8 AS "basalKcal",
              s.total_kcal::float8 AS "totalKcal", s.steps, s.exercise_min AS "exerciseMin", s.sleep_min AS "sleepMin"
         FROM (SELECT generate_series($2::date - $3::int, $2::date, interval '1 day')::date AS day) d
         LEFT JOIN daily_summary s ON s.user_id = $1 AND s.day = d.day
        ORDER BY d.day`,
      [userId, asOf, DAYS_READ - 1],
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

/** The last 90 days in the shape of every chart. With a `missing` text, each run of nulls gets a name. */
function series(days: DayValue[], missing?: typeof WATCH): SeriesDto {
  const shown = days.slice(-SERIES_DAYS);
  return {
    range: { from: shown[0].day, to: shown[shown.length - 1].day },
    points: shown.map(({ day, value }) => ({ date: day, value: rounded(value) })),
    gaps: missing ? gapsOf(shown, missing) : [],
  };
}

/** The same 90 days as the series, as the bars of the chart. */
function bars(days: DayValue[]): ActivityBarDto[] {
  return activityBars(days.slice(-SERIES_DAYS), true).map((bar) => ({ ...bar, value: rounded(bar.value) }));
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
