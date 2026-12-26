import { countedDays, goalDays } from './unfinished-day';

const days = [
  { day: '2026-06-16', value: 9000 },
  { day: '2026-06-17', value: 1200 },
];

describe('countedDays', () => {
  it.each(['steps', 'activeKcal', 'basalKcal', 'totalKcal'] as const)('leaves today out of %s, which still grows', (metric) => {
    expect(countedDays(days, metric, '2026-06-17')).toEqual([days[0], { day: '2026-06-17', value: null }]);
  });

  it.each(['weight', 'bodyFat', 'sleepMin', 'restingHr', 'hrvSdnn', 'vo2max'] as const)('counts today in %s', (metric) => {
    expect(countedDays(days, metric, '2026-06-17')).toEqual(days);
  });

  it('changes nothing in the days before today', () => {
    expect(countedDays(days, 'steps', '2026-06-18')).toEqual(days);
  });
});

describe('goalDays', () => {
  const today = '2026-06-17';

  it('leaves today out of the steps goal until it is reached', () => {
    expect(goalDays(days, 'steps', 1201, today)).toEqual([days[0], { day: today, value: null }]);
    expect(goalDays(days, 'steps', 1200, today)).toEqual(days);
  });

  it('counts today in the sleep goal, reached or not', () => {
    expect(goalDays(days, 'sleepMin', 5000, today)).toEqual(days);
  });
});
