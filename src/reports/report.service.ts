import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import { compareCounts, compareDays, comparisonOf, type MetricComparison, type RowsComparison, scopeOf, type Scope } from '../rules/comparison';
import { type DayRange, type PeriodQuery, resolvePeriod, weekCount } from '../rules/period';
import { firstDay } from './first-day';
import type { ReportDto, ReportMetricDto, ReportSideDto } from './report.dto';
import { setWeeks, workoutWeeks } from './training-weeks';

interface DailyRow {
  day: string;
  weight: number | null;
  bodyFat: number | null;
  steps: number | null;
  totalKcal: number | null;
  sleepMin: number | null;
  vo2max: number | null;
  restingHr: number | null;
  hrvSdnn: number | null;
}

const DAILY_METRICS = ['weight', 'bodyFat', 'steps', 'totalKcal', 'sleepMin', 'vo2max', 'restingHr', 'hrvSdnn'] as const;

/**
 * The report: the 10 metrics before and now. It uses the same functions as Cuerpo, Actividad and
 * Entrenos, so the figures are the same as theirs.
 */
@Injectable()
export class ReportService {
  constructor(private readonly db: DataSource) {}

  /** A period against the one before, or its first week against its last one. In all, from the first row of daily_summary. */
  async byPeriod(userId: string, query: PeriodQuery, now = new Date()): Promise<ReportDto> {
    const asOf = yesterdayInMexicoCity(now);
    const period = resolvePeriod(query, asOf, await firstDay(this.db, userId, 'training', asOf));
    const scope = scopeOf(period);
    const metrics = await this.metrics(userId, scope);
    const { beforeRange, nowRange } = comparisonOf(scope, metrics);
    return { asOf, kind: scope.kind, before: side(beforeRange), now: side(nowRange), metrics };
  }

  private async metrics(userId: string, scope: Scope): Promise<ReportMetricDto[]> {
    const read = rangeRead(scope);
    const [days, workouts, sets] = read
      ? await Promise.all([this.days(userId, read), workoutWeeks(this.db, userId, read), setWeeks(this.db, userId, read)])
      : [[], [], []];
    const daily = DAILY_METRICS.map((key) => ({
      key,
      ...compareDays(days.map((row) => ({ day: row.day, value: row[key] })), key, scope),
    }));
    return [
      ...daily,
      { key: 'strengthSessions', ...rowOf(compareCounts(workouts, ['strength'], scope)) },
      { key: 'sets', ...rowOf(compareCounts(sets, ['all'], scope)) },
    ];
  }

  /** Only the days with a row: compareDays skips the days without a value. */
  private days(userId: string, { from, to }: DayRange): Promise<DailyRow[]> {
    return this.db.query<DailyRow[]>(
      `SELECT day::text, weight_kg::float8 AS weight, body_fat_pct::float8 AS "bodyFat", steps, total_kcal::float8 AS "totalKcal",
              sleep_min AS "sleepMin", vo2max::float8 AS vo2max, resting_hr::float8 AS "restingHr", hrv_sdnn::float8 AS "hrvSdnn"
         FROM daily_summary WHERE user_id = $1 AND day BETWEEN $2 AND $3
        ORDER BY day`,
      [userId, from, to],
    );
  }
}

/** Both sides of an average, or the weeks inside the range in first against last. null without any week. */
function rangeRead(scope: Scope): DayRange | null {
  const ranges = (scope.kind === 'average' ? [scope.before, scope.now] : [scope.within]).filter((range) => range !== null);
  if (ranges.length === 0) return null;
  return { from: ranges[0].from, to: ranges[ranges.length - 1].to };
}

function side(range: DayRange | null): ReportSideDto {
  return { range, weeks: weekCount(range), stage: null };
}

/** The only row of a comparison of counts as one metric; null figures without it. */
function rowOf(comparison: RowsComparison<string>): MetricComparison {
  const { rows, ...compared } = comparison;
  const [row] = rows;
  return { ...compared, before: row?.before ?? null, now: row?.now ?? null, change: row?.change ?? null };
}
