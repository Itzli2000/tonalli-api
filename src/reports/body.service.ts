import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import { average, type DayValue, round, usualRange, type Week } from '../rules/weekly';
import { UserSettingsRepository } from '../settings/user-settings.repository';
import type { BodyDto, BodyFatChangeDto, LatestWeekDto } from './body.dto';
import { roundedWeeks, weeklySeries } from './weekly-series';

interface DailyRow {
  day: string;
  weight: number | null;
  bodyFat: number | null;
}

const SERIES_WEEKS = 13;
// The current week may be incomplete, so one more is read.
const DAYS_READ = (SERIES_WEEKS + 1) * 7;

/** What Cuerpo shows. One query reads the days; everything else is computed from them. */
@Injectable()
export class BodyService {
  constructor(
    private readonly db: DataSource,
    private readonly settings: UserSettingsRepository,
  ) {}

  async body(userId: string, now = new Date()): Promise<BodyDto> {
    const asOf = yesterdayInMexicoCity(now);
    const [days, { weightLimitKg }] = await Promise.all([this.days(userId, asOf), this.settings.get(userId)]);
    const weight = metric(days.map((d) => ({ day: d.day, value: d.weight })), asOf, 'Sin pesajes');
    const bodyFat = metric(days.map((d) => ({ day: d.day, value: d.bodyFat })), asOf, 'Sin mediciones');
    return {
      asOf,
      weight: { ...weight.shown, limitKg: weightLimitKg, usualRange: usualRange(weight.weeks) },
      bodyFat: { ...bodyFat.shown, change: change(bodyFat.weeks) },
    };
  }

  /** One row per day, with data or not, ending on `asOf`. */
  private days(userId: string, asOf: string): Promise<DailyRow[]> {
    return this.db.query<DailyRow[]>(
      `SELECT d.day::text, s.weight_kg::float8 AS weight, s.body_fat_pct::float8 AS "bodyFat"
         FROM (SELECT generate_series($2::date - $3::int, $2::date, interval '1 day')::date AS day) d
         LEFT JOIN daily_summary s ON s.user_id = $1 AND s.day = d.day
        ORDER BY d.day`,
      [userId, asOf, DAYS_READ - 1],
    );
  }
}

/** What both cards share, and the weeks it comes from. */
function metric(days: DayValue[], asOf: string, missing: string) {
  const weeks = roundedWeeks(days, asOf).filter((w) => w.complete).slice(-SERIES_WEEKS);
  const series = weeklySeries(weeks, missing);
  const { from, to } = series.range;
  // By days, not by weeks: a week with one weigh-in must not count as much as a week with seven.
  const mean = average(days.flatMap(({ day, value }) => (day >= from && day <= to && value !== null ? [value] : [])));
  return { weeks, shown: { latest: latest(weeks), average: mean === null ? null : round(mean, 1), series } };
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
