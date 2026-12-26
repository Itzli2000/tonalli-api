import type { DataSource } from 'typeorm';
import { yesterdayInMexicoCity } from '../daily/yesterday';
import type { Scope } from '../rules/comparison';
import { type DayRange, lastDayOf, type Period, type PeriodQuery, resolvePeriod } from '../rules/period';
import { firstDay, type Screen } from './first-day';
import type { PeriodDto } from './period.dto';

export interface ScreenPeriod {
  /** The last complete day. The monthly cards end on it in every period, as Inicio does. */
  yesterday: string;
  /** The last day the period reads (`lastDayOf`): today in `7d` and `30d`, yesterday in the rest. */
  asOf: string;
  /** The first day with data of the screen, up to `asOf`. */
  first: string | null;
  period: Period;
}

/** The period of a query on a screen. The four routes take it from here, so their ranges are the same. */
export async function screenPeriod(db: DataSource, userId: string, screen: Screen, query: PeriodQuery, now: Date): Promise<ScreenPeriod> {
  const yesterday = yesterdayInMexicoCity(now);
  const asOf = lastDayOf(query, yesterday);
  const first = await firstDay(db, userId, screen, asOf);
  return { yesterday, asOf, first, period: resolvePeriod(query, yesterday, first) };
}

export function periodDto({ first, period: { key, unit } }: ScreenPeriod, range: DayRange | null): PeriodDto {
  return { key, ...(unit && { unit }), range, firstDay: first };
}

/** What the period covers, with the previous one when they are compared. null without a complete week. */
export function rangeRead(range: DayRange | null, scope: Scope | null): DayRange | null {
  if (range === null) return null;
  const before = scope?.kind === 'average' ? scope.before : null;
  return { from: before?.from ?? range.from, to: range.to };
}
