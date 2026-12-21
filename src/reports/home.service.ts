import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { addDays } from '../common/local-day';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import { summarySentence } from '../rules/summary-sentence';
import { average, usualRange, Week, weeklyAverages } from '../rules/weekly';
import { UserSettingsRepository } from '../settings/user-settings.repository';
import type { UserSettings } from '../settings/user-settings';
import type { HomeDto, HomeIndicatorsDto, StaleSourceDto, WeeklyIndicatorDto } from './home.dto';
import type { ComparisonDto, GapDto, SeriesDto } from './series.dto';

interface DailyRow {
  day: string;
  weight: number | null;
  bodyFat: number | null;
  totalKcal: number | null;
  sleepMin: number | null;
  steps: number | null;
  /** null when the day is not in daily_summary, which is different from a day with 0 sessions. */
  strength: number | null;
}
type Metric = Exclude<keyof DailyRow, 'day'>;

const SERIES_WEEKS = 12;
// The current week, the 12 of the series, and 4 more to compare the oldest one with.
const WEEKS_READ = 1 + SERIES_WEEKS + 4;

/** What Inicio shows (tech spec 11.3). One query reads the days; everything else is computed from them. */
@Injectable()
export class HomeService {
  constructor(
    private readonly db: DataSource,
    private readonly settings: UserSettingsRepository,
  ) {}

  async home(userId: string, now = new Date()): Promise<HomeDto> {
    const asOf = yesterdayInMexicoCity(now);
    const [days, settings, staleSources] = await Promise.all([
      this.days(userId, asOf),
      this.settings.get(userId),
      this.staleSources(userId, now),
    ]);
    const indicators = buildIndicators(days, asOf, settings);
    const weeks = weekly(days, 'weight', asOf).filter((w) => w.complete).slice(-SERIES_WEEKS);
    const { weightLimitKg, sleepGoalMin } = settings;
    const weight = indicators.weight.value;
    return {
      asOf,
      indicators,
      marginToLimitKg: weightLimitKg === null || weight === null ? null : round(weightLimitKg - weight, 1),
      weightLimitKg,
      weightSeries: weightSeries(weeks),
      usualRange: usualRange(weeks),
      summary: summarySentence({
        weightDeltaKg4w: indicators.weight.comparison.delta,
        shortSleepNights7: shortNights(days.slice(-7), sleepGoalMin),
        sleepGoalMin,
        // On the 1st, the last complete month is already over: "este mes" would be wrong.
        strengthThisMonth: addDays(asOf, 1).endsWith('-01') ? null : indicators.strength.value,
      }),
      weightAlert: null,
      staleSources,
    };
  }

  /** The six indicators as they were on a given day. */
  async indicators(userId: string, asOf: string): Promise<HomeIndicatorsDto> {
    const [days, settings] = await Promise.all([this.days(userId, asOf), this.settings.get(userId)]);
    return buildIndicators(days, asOf, settings);
  }

  /** One row per day, with data or not, ending on `asOf`. */
  private days(userId: string, asOf: string): Promise<DailyRow[]> {
    return this.db.query<DailyRow[]>(
      `SELECT d.day::text, s.weight_kg::float8 AS weight, s.body_fat_pct::float8 AS "bodyFat",
              s.total_kcal::float8 AS "totalKcal", s.sleep_min AS "sleepMin", s.steps, s.strength_sessions AS strength
         FROM (SELECT generate_series($2::date - $3::int, $2::date, interval '1 day')::date AS day) d
         LEFT JOIN daily_summary s ON s.user_id = $1 AND s.day = d.day
        ORDER BY d.day`,
      [userId, asOf, WEEKS_READ * 7 - 1],
    );
  }

  /**
   * Health is behind after 36 h without data. Hevy is not judged by its data, because nobody trains
   * every day: it is behind when the sync fails or has not run for 24 h (tech spec 8.5).
   */
  private staleSources(userId: string, now: Date): Promise<StaleSourceDto[]> {
    return this.db.query<StaleSourceDto[]>(
      `SELECT source, last_data_at AS "lastDataAt" FROM source_status
        WHERE user_id = $1
          AND ((source = 'health' AND last_data_at < $2::timestamptz - interval '36 hours')
            OR (source = 'hevy' AND (last_error IS NOT NULL OR last_run_at < $2::timestamptz - interval '24 hours')))
        ORDER BY source`,
      [userId, now],
    );
  }
}

function buildIndicators(days: DailyRow[], asOf: string, settings: UserSettings): HomeIndicatorsDto {
  const month = asOf.slice(0, 7);
  const lastMonth = addDays(`${month}-01`, -1).slice(0, 7);
  const sessionsIn = (yearMonth: string): number | null => {
    const values = valuesOf(days.filter((d) => d.day.startsWith(yearMonth)), 'strength');
    return values.length ? values.reduce((sum, v) => sum + v, 0) : null;
  };
  const energy = mean(days.slice(-30), 'totalKcal');
  const strength = sessionsIn(month);
  return {
    weight: weeklyIndicator(days, 'weight', 'kg', asOf),
    bodyFat: weeklyIndicator(days, 'bodyFat', '%', asOf),
    energy: { value: energy, unit: 'kcal', comparison: compare(energy, mean(days.slice(-60, -30), 'totalKcal'), '30d') },
    sleep: { value: mean(days.slice(-14), 'sleepMin'), unit: 'min', goal: settings.sleepGoalMin },
    steps: { value: mean(days.slice(-30), 'steps'), unit: 'steps', goal: settings.stepsGoal },
    strength: { value: strength, unit: 'sessions', comparison: compare(strength, sessionsIn(lastMonth), 'month') },
  };
}

/** The latest week with data, even if it is the current one, against the week 4 weeks earlier. */
function weeklyIndicator(days: DailyRow[], metric: Metric, unit: 'kg' | '%', asOf: string): WeeklyIndicatorDto {
  const weeks = weekly(days, metric, asOf);
  const week = weeks.findLast((w) => w.value !== null);
  if (!week) return { value: null, unit, asOf: null, stale: false, comparison: compare(null, null, '4w') };
  const sunday = addDays(week.weekStart, 6);
  const earlier = weeks.find((w) => w.weekStart === addDays(week.weekStart, -28));
  return {
    value: week.value,
    unit,
    asOf: days.findLast((d) => d.day <= sunday && d[metric] !== null)?.day ?? null,
    stale: sunday < addDays(asOf, -7),
    comparison: compare(week.value, earlier?.value ?? null, '4w'),
  };
}

/** Weekly averages with one decimal, as they are shown. */
function weekly(days: DailyRow[], metric: Metric, asOf: string): Week[] {
  return weeklyAverages(days.map((d) => ({ day: d.day, value: d[metric] })), asOf).map((week) => ({
    ...week,
    value: week.value === null ? null : round(week.value, 1),
  }));
}

function weightSeries(weeks: Week[]): SeriesDto {
  const gaps: (GapDto & { weeks: number })[] = [];
  for (const { weekStart, value } of weeks) {
    if (value !== null) continue;
    const last = gaps.at(-1);
    if (last && addDays(last.to, 1) === weekStart) {
      last.to = addDays(weekStart, 6);
      last.weeks++;
    } else gaps.push({ from: weekStart, to: addDays(weekStart, 6), kind: 'no_weigh_ins', label: '', weeks: 1 });
  }
  return {
    range: { from: weeks[0].weekStart, to: addDays(weeks[weeks.length - 1].weekStart, 6) },
    points: weeks.map(({ weekStart, value, lowConfidence }) =>
      value === null ? { date: weekStart, value } : { date: weekStart, value, lowConfidence },
    ),
    gaps: gaps.map(({ weeks: count, ...gap }) => ({
      ...gap,
      label: `Sin pesajes, ${count} ${count === 1 ? 'semana' : 'semanas'}`,
    })),
  };
}

/** The delta is the difference of the two numbers as shown, so the screen always adds up. */
function compare(value: number | null, previous: number | null, window: ComparisonDto['window']): ComparisonDto {
  return value === null || previous === null
    ? { status: 'no_data_to_compare', previous: null, delta: null, window }
    : { status: 'ok', previous, delta: round(value - previous, 1), window };
}

/** Nights under the goal; null if any night has no data. */
function shortNights(nights: DailyRow[], goalMin: number): number | null {
  const minutes = valuesOf(nights, 'sleepMin');
  return minutes.length < nights.length ? null : minutes.filter((m) => m < goalMin).length;
}

function valuesOf(days: DailyRow[], metric: Metric): number[] {
  return days.flatMap((d) => d[metric] ?? []);
}

function mean(days: DailyRow[], metric: Metric): number | null {
  const value = average(valuesOf(days, metric));
  return value === null ? null : Math.round(value);
}

function round(value: number, decimals: number): number {
  return Number(value.toFixed(decimals));
}
