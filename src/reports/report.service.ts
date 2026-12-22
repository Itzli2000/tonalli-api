import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApiError } from '../common/api-error';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import { compareCounts, compareDays, comparisonOf, type DAY_METRICS, type MetricComparison, type RowsComparison, scopeOf, type Scope } from '../rules/comparison';
import { type DayRange, type PeriodQuery, resolvePeriod, stageWeeks, weekCount } from '../rules/period';
import type { DayValue } from '../rules/weekly';
import type { Stage } from '../stages/stage';
import { StagesRepository } from '../stages/stages.repository';
import { firstDay } from './first-day';
import type { ReportDto, ReportMetricDto, ReportSideDto, StartEndDto } from './report.dto';
import { setWeeks, workoutWeeks } from './training-weeks';

interface DailyRow {
  day: string;
  weight: number | null;
  bodyFat: number | null;
  muscleMass: number | null;
  fatMass: number | null;
  visceralFat: number | null;
  steps: number | null;
  totalKcal: number | null;
  sleepMin: number | null;
  vo2max: number | null;
  restingHr: number | null;
  hrvSdnn: number | null;
}

/** In `against`, the stage's own first week instead of another stage. */
export const FIRST_WEEK = 'first_week';

type AverageScope = Extract<Scope, { kind: 'average' }>;

/** The metrics of Cuerpo: the only ones with a start and an end of each stage. */
const BODY_METRICS = ['weight', 'bodyFat', 'muscleMass', 'fatMass', 'visceralFat'] as const;
const DAILY_METRICS = [...BODY_METRICS, 'steps', 'totalKcal', 'sleepMin', 'vo2max', 'restingHr', 'hrvSdnn'] as const;

/**
 * The report: the 13 metrics before and now. It uses the same functions as Cuerpo, Actividad and
 * Entrenos, so the figures are the same as theirs.
 */
@Injectable()
export class ReportService {
  constructor(
    private readonly db: DataSource,
    private readonly stages: StagesRepository,
  ) {}

  /** A period against the one before, or its first week against its last one. In all, from the first row of daily_summary. */
  async byPeriod(userId: string, query: PeriodQuery, now = new Date()): Promise<ReportDto> {
    const asOf = yesterdayInMexicoCity(now);
    const period = resolvePeriod(query, asOf, await firstDay(this.db, userId, 'training', asOf));
    const scope = scopeOf(period);
    const metrics = await this.metrics(userId, scope);
    const { beforeRange, nowRange } = comparisonOf(scope, metrics);
    return { asOf, kind: scope.kind, before: side(beforeRange), now: side(nowRange), metrics };
  }

  /**
   * Two stages, average against average: `against` is Antes and `stageId` is Ahora. With first_week,
   * the first week with data of the stage against its last one.
   */
  async byStages(userId: string, stageId: string, against: string, now = new Date()): Promise<ReportDto> {
    const asOf = yesterdayInMexicoCity(now);
    const [stage, before] = await Promise.all([
      this.stage(userId, stageId),
      against === FIRST_WEEK ? null : this.stage(userId, against),
    ]);
    const within = stageWeeks(stage, asOf);
    const scope: Scope = before ? { kind: 'average', before: stageWeeks(before, asOf), now: within } : { kind: 'first_last', within };
    const metrics = await this.metrics(userId, scope, scope.kind === 'average' ? scope : null);
    const { beforeRange, nowRange } = comparisonOf(scope, metrics);
    return { asOf, kind: scope.kind, before: side(beforeRange, before ?? stage), now: side(nowRange, stage), metrics };
  }

  /** The same 404 for an unknown id, a malformed one and one of another user. */
  private async stage(userId: string, id: string): Promise<Stage> {
    const stage = await this.stages.find(userId, id);
    if (!stage) throw new ApiError('NOT_FOUND', HttpStatus.NOT_FOUND, 'No such stage');
    return stage;
  }

  /** `twoStages` is the scope when it compares two stages, which alone have startEnd. */
  private async metrics(userId: string, scope: Scope, twoStages: AverageScope | null = null): Promise<ReportMetricDto[]> {
    const read = rangeRead(scope);
    const [days, workouts, sets] = read
      ? await Promise.all([this.days(userId, read), workoutWeeks(this.db, userId, read), setWeeks(this.db, userId, read)])
      : [[], [], []];
    const daily = DAILY_METRICS.map((key) => {
      const values = days.map((row) => ({ day: row.day, value: row[key] }));
      const compared = compareDays(values, key, scope);
      const startEnd = twoStages && isBodyMetric(key) && compared.status === 'ok'
        ? { before: startEndOf(values, key, twoStages.before), now: startEndOf(values, key, twoStages.now) }
        : null;
      return { key, ...compared, startEnd };
    });
    return [
      ...daily,
      { key: 'strengthSessions', ...rowOf(compareCounts(workouts, ['strength'], scope)), startEnd: null },
      { key: 'sets', ...rowOf(compareCounts(sets, ['all'], scope)), startEnd: null },
    ];
  }

  /** Only the days with a row: compareDays skips the days without a value. */
  private days(userId: string, { from, to }: DayRange): Promise<DailyRow[]> {
    return this.db.query<DailyRow[]>(
      `SELECT day::text, weight_kg::float8 AS weight, body_fat_pct::float8 AS "bodyFat", muscle_mass_kg::float8 AS "muscleMass",
              fat_mass_kg::float8 AS "fatMass", visceral_fat::float8 AS "visceralFat", steps, total_kcal::float8 AS "totalKcal",
              sleep_min AS "sleepMin", vo2max::float8 AS vo2max, resting_hr::float8 AS "restingHr", hrv_sdnn::float8 AS "hrvSdnn"
         FROM daily_summary WHERE user_id = $1 AND day BETWEEN $2 AND $3
        ORDER BY day`,
      [userId, from, to],
    );
  }
}

function isBodyMetric(key: string): boolean {
  return (BODY_METRICS as readonly string[]).includes(key);
}

/** The first and the last week with data of a stage, as in first against last. null without two different weeks. */
function startEndOf(days: DayValue[], metric: keyof typeof DAY_METRICS, within: DayRange | null): StartEndDto | null {
  const { status, before, now } = compareDays(days, metric, { kind: 'first_last', within });
  return status === 'ok' ? { start: before!, end: now! } : null;
}

/**
 * Both sides of an average, or the weeks inside the range in first against last. null without any week.
 * Two stages can come in any order, so Antes may be after Ahora.
 */
function rangeRead(scope: Scope): DayRange | null {
  const ranges = (scope.kind === 'average' ? [scope.before, scope.now] : [scope.within]).filter((range) => range !== null);
  if (ranges.length === 0) return null;
  return { from: ranges.map(({ from }) => from).sort()[0], to: ranges.map(({ to }) => to).sort().at(-1)! };
}

function side(range: DayRange | null, stage: Stage | null = null): ReportSideDto {
  const summary = stage && { id: stage.id, name: stage.name, kind: stage.kind, startsOn: stage.startsOn, endsOn: stage.endsOn };
  return { range, weeks: weekCount(range), stage: summary };
}

/** The only row of a comparison of counts as one metric; null figures without it. */
function rowOf(comparison: RowsComparison<string>): MetricComparison {
  const { rows, ...compared } = comparison;
  const [row] = rows;
  return { ...compared, before: row?.before ?? null, now: row?.now ?? null, change: row?.change ?? null };
}
