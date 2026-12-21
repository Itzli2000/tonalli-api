import { addDays } from '../common/local-day';
import type { DayRange } from './period';
import { average, mondayOf, round } from './weekly';

/** The figures of one session, as `GET /exercises/:templateId` sends them. `isRecord` is against the whole history. */
export interface SessionFigures {
  day: string;
  oneRepMaxKg: number | null;
  heaviestKg: number | null;
  volumeKg: number | null;
  isRecord: boolean;
}

export interface ExercisePoint extends Omit<SessionFigures, 'day'> {
  from: string;
  to: string;
  unit: 'session' | 'week' | 'month';
}

/** Above this many points the chart groups them, first by week and then by month. */
const MAX_POINTS = 40;

/**
 * The points of the charts of Ejercicio, oldest first: one per session up to 40 sessions, then one per
 * week, Monday to Sunday, and one per calendar month when there are more than 40 weeks with sessions.
 * The sessions come oldest first and inside `range`, which cuts the first and the last group.
 */
export function exercisePoints(sessions: SessionFigures[], range: DayRange): ExercisePoint[] {
  if (sessions.length <= MAX_POINTS) {
    // Only these fields: a session of the route has more.
    return sessions.map(({ day, oneRepMaxKg, heaviestKg, volumeKg, isRecord }) => ({
      from: day,
      to: day,
      unit: 'session',
      oneRepMaxKg,
      heaviestKg,
      volumeKg,
      isRecord,
    }));
  }
  const weeks = groups(sessions, ({ day }) => mondayOf(day));
  if (weeks.length <= MAX_POINTS) return weeks.map((week) => point(week, 'week', range));
  return groups(sessions, ({ day }) => day.slice(0, 7)).map((month) => point(month, 'month', range));
}

function groups(sessions: SessionFigures[], keyOf: (session: SessionFigures) => string): SessionFigures[][] {
  const byKey = new Map<string, SessionFigures[]>();
  for (const session of sessions) byKey.set(keyOf(session), [...(byKey.get(keyOf(session)) ?? []), session]);
  return [...byKey.values()];
}

/** The best 1RM and the heaviest weight of the group, its tonnage per session, and whether it holds a record. */
function point(sessions: SessionFigures[], unit: 'week' | 'month', range: DayRange): ExercisePoint {
  const { day } = sessions[0];
  const start = unit === 'week' ? mondayOf(day) : `${day.slice(0, 7)}-01`;
  const end = unit === 'week' ? addDays(start, 6) : lastOfMonth(start);
  const volume = average(sessions.flatMap(({ volumeKg }) => volumeKg ?? []));
  return {
    from: start < range.from ? range.from : start,
    to: end > range.to ? range.to : end,
    unit,
    oneRepMaxKg: highest(sessions.flatMap(({ oneRepMaxKg }) => oneRepMaxKg ?? [])),
    heaviestKg: highest(sessions.flatMap(({ heaviestKg }) => heaviestKg ?? [])),
    volumeKg: volume === null ? null : round(volume, 1),
    isRecord: sessions.some(({ isRecord }) => isRecord),
  };
}

/** The figures of a session come rounded, so the highest one needs no rounding. */
function highest(kilos: number[]): number | null {
  return kilos.length ? Math.max(...kilos) : null;
}

function lastOfMonth(first: string): string {
  const [year, month] = first.split('-').map(Number);
  // Day 0 of the next month is the last one of this month; Date.UTC counts months from 0.
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}
