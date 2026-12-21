import { MIN_DAYS_WITH_DATA } from './moving-average';
import { average, DayValue } from './weekly';

const WEEK_DAYS = 7;
/** The recent days that keep one bar each. The other 63 of the 90 are 9 whole weeks. */
const DAILY_BARS = 27;

export interface ActivityBar {
  from: string;
  to: string;
  value: number | null;
}

export interface GoalCount {
  reached: number;
  withData: number;
}

/**
 * The bars of a chart: weekly averages for the older days, then one bar per day. Weeks are counted
 * from the first day received, not from Monday, so none is cut. A week with fewer than 4 days with
 * data is null, the same rule as the moving average.
 */
export function activityBars(days: DayValue[]): ActivityBar[] {
  const older = days.slice(0, -DAILY_BARS);
  const bars: ActivityBar[] = [];
  for (let start = 0; start < older.length; start += WEEK_DAYS) {
    const week = older.slice(start, start + WEEK_DAYS);
    const values = week.flatMap(({ value }) => value ?? []);
    bars.push({
      from: week[0].day,
      to: week[week.length - 1].day,
      value: values.length < MIN_DAYS_WITH_DATA ? null : average(values),
    });
  }
  return [...bars, ...days.slice(-DAILY_BARS).map(({ day, value }) => ({ from: day, to: day, value }))];
}

/** How many days reached the goal, out of the days with data. */
export function goalCount(days: DayValue[], goal: number): GoalCount {
  const values = days.flatMap(({ value }) => value ?? []);
  return { reached: values.filter((value) => value >= goal).length, withData: values.length };
}
