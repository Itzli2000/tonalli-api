import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { addDays } from '../common/local-day';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import { compareDays, comparisonOf, scopeOf, type Scope } from '../rules/comparison';
import { type DayRange, type Period, type PeriodQuery, resolvePeriod } from '../rules/period';
import { average, type DayValue, round, usualRange, type Week } from '../rules/weekly';
import { SourcesService } from '../sources/sources.service';
import { UserSettingsRepository } from '../settings/user-settings.repository';
import { StagesRepository } from '../stages/stages.repository';
import type { BodyDto, BodyFatChangeDto, CompositionMetricDto, LatestWeekDto } from './body.dto';
import { firstDay } from './first-day';
import { DEFAULT_PERIOD } from './period-query';
import { scaleLatest } from './scale-latest';
import { roundedWeeks, weeklySeries } from './weekly-series';

interface DailyRow {
  day: string;
  weight: number | null;
  bodyFat: number | null;
  fatMass: number | null;
  muscleMass: number | null;
}

/** In 7d, the weeks before it that are drawn in grey. */
const CONTEXT_WEEKS = 4;

/** What Cuerpo shows. One query reads the days; everything else is computed from them. */
@Injectable()
export class BodyService {
  constructor(
    private readonly db: DataSource,
    private readonly settings: UserSettingsRepository,
    private readonly stages: StagesRepository,
    private readonly sources: SourcesService,
  ) {}

  async body(userId: string, query: PeriodQuery = DEFAULT_PERIOD, now = new Date()): Promise<BodyDto> {
    const asOf = yesterdayInMexicoCity(now);
    const [first, { weightLimitKg }] = await Promise.all([firstDay(this.db, userId, 'body', asOf), this.settings.get(userId)]);
    const period = resolvePeriod(query, asOf, first);
    const scope = query.compare ? scopeOf(period) : null;
    const read = rangeRead(period, scope);
    // 7d draws no bands, as its approved image.
    const bands = period.key === '7d' ? null : period.weeks;
    const [days, stages, sourceRows, lastMeasuredAt] = await Promise.all([
      read === null ? [] : this.days(userId, read),
      bands === null ? [] : this.stages.touching(userId, bands),
      this.sources.rows(userId),
      this.sources.lastMeasuredAt(userId),
    ]);
    const scaleRow = sourceRows.find((row) => row.source === 'renpho') ?? null;
    const weightDays = days.map(({ day, weight }) => ({ day, value: weight }));
    const bodyFatDays = days.map(({ day, bodyFat }) => ({ day, value: bodyFat }));
    const weight = metric(weightDays, period, 'Sin pesajes');
    const bodyFat = metric(bodyFatDays, period, 'Sin mediciones');
    const comparisons = scope && { weight: compareDays(weightDays, 'weight', scope), bodyFat: compareDays(bodyFatDays, 'bodyFat', scope) };
    return {
      asOf,
      period: { key: period.key, range: period.weeks, firstDay: first },
      comparison: scope && comparisons && comparisonOf(scope, [comparisons.weight, comparisons.bodyFat]),
      weight: { ...weight.shown, limitKg: weightLimitKg, usualRange: usualRange(weight.weeks), comparison: comparisons?.weight ?? null },
      bodyFat: { ...bodyFat.shown, change: change(bodyFat.weeks), comparison: comparisons?.bodyFat ?? null },
      // Not part of `comparison` above: its ranges are those of weight and body fat only.
      composition: {
        fatMass: compositionMetric(days.map(({ day, fatMass }) => ({ day, value: fatMass })), 'fatMass', 'Sin pesajes', period, scope),
        muscleMass: compositionMetric(
          days.map(({ day, muscleMass }) => ({ day, value: muscleMass })), 'muscleMass', 'Sin datos de la báscula', period, scope,
        ),
      },
      // Outside the period: it is always the latest there is.
      scaleLatest: await scaleLatest(this.db, userId, asOf, scaleRow, lastMeasuredAt, now),
      stages: stages.map(({ id, name, kind, startsOn, endsOn }) => ({ id, name, kind, startsOn, endsOn })),
    };
  }

  /** One row per day, with data or not. */
  private days(userId: string, { from, to }: DayRange): Promise<DailyRow[]> {
    return this.db.query<DailyRow[]>(
      `SELECT d.day::text, s.weight_kg::float8 AS weight, s.body_fat_pct::float8 AS "bodyFat",
              s.fat_mass_kg::float8 AS "fatMass", s.muscle_mass_kg::float8 AS "muscleMass"
         FROM (SELECT generate_series($2::date, $3::date, interval '1 day')::date AS day) d
         LEFT JOIN daily_summary s ON s.user_id = $1 AND s.day = d.day
        ORDER BY d.day`,
      [userId, from, to],
    );
  }
}

/**
 * The weeks of the period, with the four before it in 7d and the previous period when it is compared.
 * Days after the last complete week count for nothing. null without a complete week.
 */
function rangeRead({ key, weeks, previous }: Period, scope: Scope | null): DayRange | null {
  if (weeks === null) return null;
  const starts = [weeks.from];
  if (key === '7d') starts.push(addDays(weeks.from, -CONTEXT_WEEKS * 7));
  if (scope?.kind === 'average' && previous !== null) starts.push(previous.from);
  return { from: starts.sort()[0], to: weeks.to };
}

/** What both cards share, from the complete weeks of the period. Without any, everything is null. */
function metric(days: DayValue[], { key, weeks: range }: Period, missing: string) {
  if (range === null) return { weeks: [], shown: { latest: null, average: null, series: null, context: null } };
  const all = roundedWeeks(days, range.to);
  const weeks = all.filter((w) => w.weekStart >= range.from);
  // By days, not by weeks: a week with one weigh-in must not count as much as a week with seven.
  const mean = average(days.flatMap(({ day, value }) => (day >= range.from && value !== null ? [value] : [])));
  return {
    weeks,
    shown: {
      latest: latest(weeks),
      average: mean === null ? null : round(mean, 1),
      series: weeklySeries(weeks, missing),
      context: key === '7d' ? weeklySeries(all.filter((w) => w.weekStart < range.from), missing) : null,
    },
  };
}

/** One of the two masses, with everything body fat has. Both come from the same days, so their series have the same weeks. */
function compositionMetric(
  days: DayValue[],
  key: 'fatMass' | 'muscleMass',
  missing: string,
  period: Period,
  scope: Scope | null,
): CompositionMetricDto {
  const { weeks, shown } = metric(days, period, missing);
  return { ...shown, change: change(weeks), comparison: scope && compareDays(days, key, scope) };
}

function latest(weeks: Week[]): LatestWeekDto | null {
  const week = weeks.findLast((w) => w.value !== null);
  if (!week || week.value === null) return null;
  return { value: week.value, weekStart: week.weekStart, lowConfidence: week.lowConfidence };
}

/** From the first week with data to the last one, as both are shown. The list has every week, so positions are weeks. */
function change(weeks: Week[]): BodyFatChangeDto | null {
  const withData = weeks.flatMap(({ value }, position) => (value === null ? [] : [{ value, position }]));
  const first = withData.at(0);
  const last = withData.at(-1);
  if (!first || !last || first === last) return null;
  return { delta: round(last.value - first.value, 1), weeks: last.position - first.position };
}
