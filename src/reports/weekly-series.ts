import { addDays } from '../common/local-day';
import { type DayValue, round, type Week, weeklyAverages } from '../rules/weekly';
import type { GapDto, SeriesDto } from './series.dto';

/** Weekly averages with one decimal, as they are shown. */
export function roundedWeeks(days: DayValue[], asOf: string): Week[] {
  return weeklyAverages(days, asOf).map((week) => ({
    ...week,
    value: week.value === null ? null : round(week.value, 1),
  }));
}

/** Weeks in the shape of every chart. Each run of weeks without data gets a name that starts with `missing`. */
export function weeklySeries(weeks: Week[], missing: string): SeriesDto {
  const gaps: (GapDto & { weeks: number })[] = [];
  for (const { weekStart, value } of weeks) {
    if (value !== null) continue;
    const last = gaps.at(-1);
    if (last && addDays(last.to, 1) === weekStart) {
      last.to = addDays(weekStart, 6);
      last.weeks++;
    } else gaps.push({ from: weekStart, to: addDays(weekStart, 6), kind: 'no_weigh_ins', label: '', weeks: 1 });
  }
  return {
    range: { from: weeks[0].weekStart, to: addDays(weeks[weeks.length - 1].weekStart, 6) },
    points: weeks.map(({ weekStart, value, lowConfidence }) =>
      value === null ? { date: weekStart, value } : { date: weekStart, value, lowConfidence },
    ),
    gaps: gaps.map(({ weeks: count, ...gap }) => ({
      ...gap,
      label: `${missing}, ${count} ${count === 1 ? 'semana' : 'semanas'}`,
    })),
  };
}
