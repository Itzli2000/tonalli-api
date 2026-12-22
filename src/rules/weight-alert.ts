import { roundedWeeks } from '../reports/weekly-series';
import { lastSunday } from './period';
import type { DayValue } from './weekly';

export interface WeightAlert {
  weeksAbove: number;
  limitKg: number;
  /** The Monday of the first week of the streak. */
  since: string;
}

/**
 * Rule 6: the latest complete weeks with weigh-ins are all above the limit, at least `alertWeeks` of
 * them. A week without weigh-ins neither counts nor ends the streak. null without a limit.
 */
export function weightAlert(days: DayValue[], limitKg: number | null, alertWeeks: number, asOf: string): WeightAlert | null {
  if (limitKg === null) return null;
  let weeksAbove = 0;
  let since = '';
  for (const { weekStart, value } of roundedWeeks(days, lastSunday(asOf)).reverse()) {
    if (value === null) continue;
    if (value <= limitKg) break;
    weeksAbove++;
    since = weekStart;
  }
  return weeksAbove >= alertWeeks ? { weeksAbove, limitKg, since } : null;
}
