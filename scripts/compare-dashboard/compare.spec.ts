import { compareDays, readColumn } from './compare';

const map = (values: Record<string, number | null>) => new Map(Object.entries(values));

describe('compareDays', () => {
  it('counts equal values', () => {
    expect(compareDays(map({ '2026-01-01': 5 }), map({ '2026-01-01': 5 }))).toEqual({
      equal: 1,
      differ: 0,
      missingOurs: 0,
      missingTheirs: 0,
      worst: [],
    });
  });

  it('measures the difference against the dashboard value', () => {
    const result = compareDays(map({ '2026-01-01': 101 }), map({ '2026-01-01': 100 }));
    expect(result.differ).toBe(1);
    expect(result.worst).toEqual([{ day: '2026-01-01', diffPct: 1 }]);
  });

  it('counts a day that only one side has, null or absent, and never as a difference', () => {
    const result = compareDays(
      map({ '2026-01-01': null, '2026-01-03': 7, '2026-01-04': null }),
      map({ '2026-01-01': 5, '2026-01-02': 5, '2026-01-04': null }),
    );
    expect(result).toEqual({ equal: 0, differ: 0, missingOurs: 2, missingTheirs: 1, worst: [] });
  });

  it('a value the CSV only rounded is equal, up to half of its last decimal', () => {
    const theirs = map({ '2026-01-01': 7.5, '2026-01-02': 7.5, '2026-01-03': 7.5 });
    const ours = map({ '2026-01-01': 7.45, '2026-01-02': 7.55, '2026-01-03': 7.56 });
    expect(compareDays(ours, theirs, 1)).toMatchObject({ equal: 2, differ: 1, worst: [{ day: '2026-01-03' }] });
  });

  it('lists the 5 largest differences, largest first', () => {
    const days = [1, 2, 3, 4, 5, 6].map((n) => `2026-01-0${n}`);
    const ours = new Map(days.map((day, i) => [day, 100 + i + 1]));
    const theirs = new Map(days.map((day) => [day, 100]));
    const { differ, worst } = compareDays(ours, theirs);
    expect(differ).toBe(6);
    expect(worst.map((w) => w.diffPct)).toEqual([6, 5, 4, 3, 2]);
  });

  it('a dashboard value of 0 against another number is a 100% difference', () => {
    expect(compareDays(map({ '2026-01-01': 3 }), map({ '2026-01-01': 0 })).worst[0].diffPct).toBe(100);
  });
});

describe('readColumn', () => {
  const csv = 'fecha,pasos,sueno_h\n2026-01-01,100,7.5\n2026-01-02,,6.0\n';

  it('reads one column by day, with an empty cell as null', () => {
    expect(readColumn(csv, 'fecha', 'pasos')).toEqual(map({ '2026-01-01': 100, '2026-01-02': null }));
  });

  it('rejects a file without the column', () => {
    expect(() => readColumn(csv, 'fecha', 'steps')).toThrow('column not found: steps');
  });
});
