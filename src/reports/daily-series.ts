import { addDays } from '../common/local-day';
import { type DayValue, round } from '../rules/weekly';
import type { GapDto, SeriesDto } from './series.dto';

/** How a run of days without data is named: "Sin pesajes, 2 días". */
export interface MissingDays {
  kind: GapDto['kind'];
  label: string;
  one: string;
  many: string;
}

/** Days in the shape of every chart, one point each. With `missing`, each run of days without data gets a name. */
export function dailySeries(days: DayValue[], decimals: number, missing?: MissingDays): SeriesDto {
  return {
    range: { from: days[0].day, to: days[days.length - 1].day },
    points: days.map(({ day, value }) => ({ date: day, value: value === null ? null : round(value, decimals) })),
    gaps: missing ? gapsOf(days, missing) : [],
  };
}

function gapsOf(days: DayValue[], { kind, label, one, many }: MissingDays): GapDto[] {
  const runs: { from: string; to: string; count: number }[] = [];
  for (const { day, value } of days) {
    if (value !== null) continue;
    const last = runs.at(-1);
    if (last && addDays(last.to, 1) === day) {
      last.to = day;
      last.count++;
    } else runs.push({ from: day, to: day, count: 1 });
  }
  return runs.map(({ from, to, count }) => ({ from, to, kind, label: `${label}, ${count} ${count === 1 ? one : many}` }));
}
