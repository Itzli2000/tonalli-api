import { addDays } from '../common/local-day';
import { changeOf } from './comparison';
import { type DayValue, round } from './weekly';

export interface LatestWithChange {
  value: number | null;
  day: string | null;
  change: number | null;
  previousDay: string | null;
}

/** The change is against about this many days before, and only against a day inside the window (design D12). */
const TARGET_DAYS = 30;
const MIN_DAYS = 15;
const MAX_DAYS = 45;

/**
 * The latest day with a value and its change against the day with a value closest to 30 days before,
 * from 15 to 45; on a tie, the more recent one. Both are rounded as they are shown before the change.
 */
export function latestWithChange(days: DayValue[], decimals: 0 | 1): LatestWithChange {
  const withValue = days
    .flatMap(({ day, value }) => (value === null ? [] : [{ day, value }]))
    .sort((a, b) => b.day.localeCompare(a.day));
  const latest = withValue.at(0);
  if (!latest) return { value: null, day: null, change: null, previousDay: null };

  const from = addDays(latest.day, -MAX_DAYS);
  const to = addDays(latest.day, -MIN_DAYS);
  const target = Date.parse(addDays(latest.day, -TARGET_DAYS));
  const distance = (day: string) => Math.abs(Date.parse(day) - target);
  // Newest first and a stable sort, so a tie keeps the more recent day.
  const previous = withValue.filter(({ day }) => day >= from && day <= to).sort((a, b) => distance(a.day) - distance(b.day)).at(0);

  const value = round(latest.value, decimals);
  return {
    value,
    day: latest.day,
    change: previous ? changeOf(round(previous.value, decimals), value, decimals) : null,
    previousDay: previous?.day ?? null,
  };
}
