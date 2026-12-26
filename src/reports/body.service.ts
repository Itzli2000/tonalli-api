import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { toLocalDay } from '../common/local-day';
import { compareDays, comparisonOf, scopeOf, type Scope } from '../rules/comparison';
import { coveredRange, dayCount, type DayRange, type Period, type PeriodQuery, wholeWeeks } from '../rules/period';
import { average, type DayValue, mondayOf, round, usualDayRange, usualRange, type Week } from '../rules/weekly';
import { SourcesService } from '../sources/sources.service';
import { UserSettingsRepository } from '../settings/user-settings.repository';
import { StagesRepository } from '../stages/stages.repository';
import type { BodyDto, BodyFatChangeDto, BodyMetricDto, CompositionMetricDto, LatestWeekDto, UsualRangeDto } from './body.dto';
import { dailySeries } from './daily-series';
import { DEFAULT_PERIOD } from './period-query';
import { scaleLatest } from './scale-latest';
import { periodDto, rangeRead, screenPeriod } from './screen-period';
import { roundedWeeks, weeklySeries } from './weekly-series';

interface DailyRow {
  day: string;
  weight: number | null;
  bodyFat: number | null;
  fatMass: number | null;
  muscleMass: number | null;
}

/** The figures of a metric. The last two are shown only in some cards. */
interface MetricFigures {
  shown: Omit<BodyMetricDto, 'comparison'>;
  usualRange: UsualRangeDto | null;
  change: BodyFatChangeDto | null;
}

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
    const [resolved, { weightLimitKg }] = await Promise.all([
      screenPeriod(this.db, userId, 'body', query, now),
      this.settings.get(userId),
    ]);
    const { asOf, period } = resolved;
    const range = coveredRange(period);
    const scope = query.compare ? scopeOf(period) : null;
    const read = rangeRead(range, scope);
    // 7d draws no bands, as its approved image.
    const bands = period.key === '7d' ? null : range;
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
      period: periodDto(resolved, range),
      comparison: scope && comparisons && comparisonOf(scope, [comparisons.weight, comparisons.bodyFat]),
      weight: { ...weight.shown, limitKg: weightLimitKg, usualRange: weight.usualRange, comparison: comparisons?.weight ?? null },
      bodyFat: { ...bodyFat.shown, change: bodyFat.change, comparison: comparisons?.bodyFat ?? null },
      // Not part of `comparison` above: its ranges are those of weight and body fat only.
      composition: {
        fatMass: compositionMetric(days.map(({ day, fatMass }) => ({ day, value: fatMass })), 'fatMass', 'Sin pesajes', period, scope),
        muscleMass: compositionMetric(
          days.map(({ day, muscleMass }) => ({ day, value: muscleMass })), 'muscleMass', 'Sin datos de la báscula', period, scope,
        ),
      },
      // Outside the period: it is always the latest there is, that of today included.
      scaleLatest: await scaleLatest(this.db, userId, toLocalDay(now), scaleRow, lastMeasuredAt, now),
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

/** What every card shares. `days` may start before the period; those days count for nothing here. */
function metric(days: DayValue[], period: Period, missing: string): MetricFigures {
  const range = coveredRange(period);
  if (range === null) return { shown: { latest: null, average: null, series: null, context: null }, usualRange: null, change: null };
  const inPeriod = days.filter(({ day }) => day >= range.from);
  const withData = inPeriod.flatMap(({ day, value }) => (value === null ? [] : [{ day, value }]));
  // By days, not by weeks: a week with one weigh-in must not count as much as a week with seven.
  const mean = average(withData.map(({ value }) => value));
  const shown = { average: mean === null ? null : round(mean, 1), context: null };
  if (period.unit === 'day') {
    return {
      shown: {
        ...shown,
        latest: latestDay(withData),
        series: dailySeries(inPeriod, 1, { kind: 'no_weigh_ins', label: missing, one: 'día', many: 'días' }),
        daysWithData: withData.length,
      },
      usualRange: usualDayRange(inPeriod),
      change: changeByDays(withData),
    };
  }
  const weeks = roundedWeeks(inPeriod, range.to);
  return {
    shown: { ...shown, latest: latest(weeks), series: weeklySeries(weeks, missing) },
    usualRange: usualRange(weeks),
    change: change(weeks),
  };
}

/** One of the two masses, with everything body fat has. Both come from the same days, so their series have the same points. */
function compositionMetric(
  days: DayValue[],
  key: 'fatMass' | 'muscleMass',
  missing: string,
  period: Period,
  scope: Scope | null,
): CompositionMetricDto {
  const { shown, change } = metric(days, period, missing);
  return { ...shown, change, comparison: scope && compareDays(days, key, scope) };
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

type WithValue = DayValue & { value: number };

/** The last weigh-in itself. A single day has no few days behind it, so it is never of low confidence. */
function latestDay(withData: WithValue[]): LatestWeekDto | null {
  const last = withData.at(-1);
  return last ? { value: round(last.value, 1), weekStart: mondayOf(last.day), lowConfidence: false, day: last.day } : null;
}

/** From the first day with data to the last one, as both are shown. */
function changeByDays(withData: WithValue[]): BodyFatChangeDto | null {
  const first = withData.at(0);
  const last = withData.at(-1);
  if (!first || !last || first === last) return null;
  const days = dayCount({ from: first.day, to: last.day }) - 1;
  return { delta: round(round(last.value, 1) - round(first.value, 1), 1), weeks: wholeWeeks(days), days };
}
