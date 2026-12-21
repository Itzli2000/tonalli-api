import { average, DayValue } from './weekly';

const WEEK_DAYS = 7;
/** The recent days that keep one bar each in the 90 days of today. The other 63 are 9 whole weeks. */
const DAILY_BARS = 27;
const MAX_DAILY_BARS = 31;
const MAX_WEEKLY_BARS = 26;

export interface ActivityBar {
  from: string;
  to: string;
  value: number | null;
  /** The dates are not enough to tell a cut week from a day. */
  unit: 'day' | 'week' | 'month';
}

export interface GoalCount {
  reached: number;
  withData: number;
}

/**
 * The bars of a chart. With `as90d`, the ones of the option of 90 days: 9 weeks and then 27 days.
 * Any other period has one kind: days up to 31 days, weeks up to 26 weeks, and then calendar months.
 */
export function activityBars(days: DayValue[], as90d: boolean): ActivityBar[] {
  if (as90d) return [...weeklyBars(days.slice(0, -DAILY_BARS)), ...dailyBars(days.slice(-DAILY_BARS))];
  if (days.length <= MAX_DAILY_BARS) return dailyBars(days);
  if (days.length <= MAX_WEEKLY_BARS * WEEK_DAYS) return weeklyBars(days);
  return group(days, 'month', ({ day }) => day.slice(0, 7));
}

function dailyBars(days: DayValue[]): ActivityBar[] {
  return group(days, 'day', ({ day }) => day);
}

/** Weeks are counted back from the last day, not from Monday, so only the first one can be short. */
function weeklyBars(days: DayValue[]): ActivityBar[] {
  return group(days, 'week', (_, index) => Math.floor((days.length - 1 - index) / WEEK_DAYS));
}

/** One bar for the days with the same key. It is null without data in at least half of its days: 4 of 7. */
function group(days: DayValue[], unit: ActivityBar['unit'], keyOf: (day: DayValue, index: number) => string | number): ActivityBar[] {
  const groups = new Map<string | number, DayValue[]>();
  days.forEach((day, index) => {
    const key = keyOf(day, index);
    groups.set(key, [...(groups.get(key) ?? []), day]);
  });
  return [...groups.values()].map((bar) => {
    const values = bar.flatMap(({ value }) => value ?? []);
    const enough = values.length >= bar.length / 2;
    return { from: bar[0].day, to: bar[bar.length - 1].day, value: enough ? average(values) : null, unit };
  });
}

/** How many days reached the goal, out of the days with data. */
export function goalCount(days: DayValue[], goal: number): GoalCount {
  const values = days.flatMap(({ value }) => value ?? []);
  return { reached: values.filter((value) => value >= goal).length, withData: values.length };
}
