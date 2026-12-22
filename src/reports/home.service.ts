import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { addDays } from '../common/local-day';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import { summarySentence } from '../rules/summary-sentence';
import { average, type DayValue, round } from '../rules/weekly';
import { weightAlert } from '../rules/weight-alert';
import { UserSettingsRepository } from '../settings/user-settings.repository';
import type { UserSettings } from '../settings/user-settings';
import { isStaleOnHome } from '../sources/source-state';
import { SourcesService } from '../sources/sources.service';
import type { HomeDto, HomeIndicatorsDto, StaleSourceDto, WeeklyIndicatorDto } from './home.dto';
import type { ComparisonDto } from './series.dto';
import { roundedWeeks, weeklySeries } from './weekly-series';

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

/** What Inicio shows (tech spec 11.3). The weight alert reads all the weigh-ins; the rest, the latest weeks. */
@Injectable()
export class HomeService {
  constructor(
    private readonly db: DataSource,
    private readonly settings: UserSettingsRepository,
    private readonly sources: SourcesService,
  ) {}

  async home(userId: string, now = new Date()): Promise<HomeDto> {
    const asOf = yesterdayInMexicoCity(now);
    const [days, weighIns, settings, staleSources] = await Promise.all([
      this.days(userId, asOf),
      this.weighIns(userId, asOf),
      this.settings.get(userId),
      this.staleSources(userId, now),
    ]);
    const indicators = buildIndicators(days, asOf, settings);
    const weeks = roundedWeeks(daily(days, 'weight'), asOf).filter((w) => w.complete).slice(-SERIES_WEEKS);
    const { weightLimitKg, sleepGoalMin } = settings;
    const weight = indicators.weight.value;
    return {
      asOf,
      indicators,
      marginToLimitKg: weightLimitKg === null || weight === null ? null : round(weightLimitKg - weight, 1),
      weightLimitKg,
      weightSeries: weeklySeries(weeks, 'Sin pesajes'),
      summary: summarySentence({
        weightDeltaKg4w: indicators.weight.comparison.delta,
        shortSleepNights7: shortNights(days.slice(-7), sleepGoalMin),
        sleepGoalMin,
        // On the 1st, the last complete month is already over: "este mes" would be wrong.
        strengthThisMonth: addDays(asOf, 1).endsWith('-01') ? null : indicators.strength.value,
      }),
      weightAlert: weightAlert(weighIns, weightLimitKg, settings.alertWeeks, asOf),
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

  /** Every day with a weight up to `asOf`: the streak of the alert has no maximum. */
  private weighIns(userId: string, asOf: string): Promise<DayValue[]> {
    return this.db.query<DayValue[]>(
      `SELECT day::text, weight_kg::float8 AS value FROM daily_summary
        WHERE user_id = $1 AND day <= $2 AND weight_kg IS NOT NULL
        ORDER BY day`,
      [userId, asOf],
    );
  }

  private async staleSources(userId: string, now: Date): Promise<StaleSourceDto[]> {
    const rows = await this.sources.rows(userId);
    return rows
      .filter((row) => isStaleOnHome(row, now))
      // The scale is never stale on Inicio (D7).
      .map(({ source, lastDataAt }) => ({ source: source as StaleSourceDto['source'], lastDataAt }));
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
  const weeks = roundedWeeks(daily(days, metric), asOf);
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

function daily(days: DailyRow[], metric: Metric): DayValue[] {
  return days.map((d) => ({ day: d.day, value: d[metric] }));
}

function valuesOf(days: DailyRow[], metric: Metric): number[] {
  return days.flatMap((d) => d[metric] ?? []);
}

function mean(days: DailyRow[], metric: Metric): number | null {
  const value = average(valuesOf(days, metric));
  return value === null ? null : Math.round(value);
}
