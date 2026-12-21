import { addDays } from '../common/local-day';
import { exercisePoints, type SessionFigures } from './exercise-points';

// Made-up figures. 2026-01-05 is a Monday.
const MONDAY = '2026-01-05';
const session = (
  day: string,
  oneRepMaxKg: number | null = 50,
  heaviestKg: number | null = 40,
  volumeKg: number | null = 1000,
  isRecord = false,
): SessionFigures => ({ day, oneRepMaxKg, heaviestKg, volumeKg, isRecord });
/** `count` sessions, one every `every` days from `from`. */
const many = (count: number, every: number, from = MONDAY) => Array.from({ length: count }, (_, i) => session(addDays(from, i * every)));
const range = (from: string, to: string) => ({ from, to });

describe('exercisePoints', () => {
  it('has no points without sessions', () => {
    expect(exercisePoints([], range(MONDAY, '2026-03-31'))).toEqual([]);
  });

  it('has one point per session up to 40, two on the same day included', () => {
    const sessions = [...many(39, 2), session(MONDAY, 60, 45, 500, true)];
    const points = exercisePoints(sessions, range(MONDAY, '2026-03-31'));
    expect(points).toHaveLength(40);
    expect(points[0]).toEqual({ from: MONDAY, to: MONDAY, unit: 'session', oneRepMaxKg: 50, heaviestKg: 40, volumeKg: 1000, isRecord: false });
    expect(points[39]).toEqual({ from: MONDAY, to: MONDAY, unit: 'session', oneRepMaxKg: 60, heaviestKg: 45, volumeKg: 500, isRecord: true });
  });

  it('with 41 sessions, has one point per week from Monday to Sunday, cut by the period', () => {
    // From a Wednesday to a Saturday, every 2 days, in 12 weeks.
    const points = exercisePoints(many(41, 2, '2026-01-07'), range('2026-01-07', '2026-03-28'));
    expect(points).toHaveLength(12);
    expect(points[0]).toMatchObject({ from: '2026-01-07', to: '2026-01-11', unit: 'week' });
    expect(points[1]).toMatchObject({ from: '2026-01-12', to: '2026-01-18', unit: 'week' });
    expect(points[11]).toMatchObject({ from: '2026-03-23', to: '2026-03-28', unit: 'week' });
  });

  it('a week takes the best 1RM, the heaviest weight and the tonnage per session of its sessions', () => {
    const week = [session(MONDAY, 50, 40, 1000), session(addDays(MONDAY, 2), 55, 38, 1500), session(addDays(MONDAY, 4), null, null, null)];
    const points = exercisePoints([...week, ...many(38, 7, addDays(MONDAY, 7))], range(MONDAY, '2026-12-31'));
    expect(points[0]).toEqual({ from: MONDAY, to: addDays(MONDAY, 6), unit: 'week', oneRepMaxKg: 55, heaviestKg: 40, volumeKg: 1250, isRecord: false });
  });

  it('rounds the tonnage per session to one decimal, and a group without figures is null', () => {
    const week = [session(MONDAY, null, null, 100), session(addDays(MONDAY, 1), null, null, 100.5), session(addDays(MONDAY, 2), null, null, 100.2)];
    const empty = [session(addDays(MONDAY, 7), null, null, null)];
    const points = exercisePoints([...week, ...empty, ...many(37, 7, addDays(MONDAY, 14))], range(MONDAY, '2026-12-31'));
    expect(points[0]).toMatchObject({ oneRepMaxKg: null, heaviestKg: null, volumeKg: 100.2 });
    expect(points[1]).toMatchObject({ oneRepMaxKg: null, heaviestKg: null, volumeKg: null });
  });

  it('has one point per week while there are up to 40 weeks with sessions', () => {
    const twoPerWeek = Array.from({ length: 80 }, (_, i) => session(addDays(MONDAY, Math.floor(i / 2) * 7 + (i % 2))));
    const points = exercisePoints(twoPerWeek, range(MONDAY, '2026-12-31'));
    expect(points).toHaveLength(40);
    expect(points.every(({ unit }) => unit === 'week')).toBe(true);
  });

  it('with more than 40 weeks with sessions, has one point per calendar month, cut by the period', () => {
    // Every 4 days from 2026-01-20 to 2026-12-10: 47 weeks.
    const points = exercisePoints(many(82, 4, '2026-01-20'), range('2026-01-20', '2026-12-10'));
    expect(points).toHaveLength(12);
    expect(points[0]).toMatchObject({ from: '2026-01-20', to: '2026-01-31', unit: 'month' });
    expect(points[1]).toMatchObject({ from: '2026-02-01', to: '2026-02-28', unit: 'month' });
    expect(points[11]).toMatchObject({ from: '2026-12-01', to: '2026-12-10', unit: 'month' });
  });

  it('keeps apart the same month of two years', () => {
    const points = exercisePoints(many(120, 4), range(MONDAY, '2027-04-30'));
    expect(points[0]).toMatchObject({ from: MONDAY, to: '2026-01-31' });
    expect(points[12]).toMatchObject({ from: '2027-01-01', to: '2027-01-31' });
  });

  it('marks a week or a month that holds a record, by any of its sessions', () => {
    const weekly = many(41, 2);
    weekly[4] = { ...weekly[4], isRecord: true }; // 2026-01-13, in the second week
    expect(exercisePoints(weekly, range(MONDAY, '2026-12-31')).map(({ isRecord }) => isRecord).slice(0, 3)).toEqual([false, true, false]);

    const monthly = many(82, 4);
    monthly[10] = { ...monthly[10], isRecord: true }; // 2026-02-14
    expect(exercisePoints(monthly, range(MONDAY, '2026-12-31')).map(({ isRecord }) => isRecord).slice(0, 3)).toEqual([false, true, false]);
  });
});
