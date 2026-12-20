// A made-up history batch, in the shape the local script sends (M5 plan, Task 5). No value is real.
export const historyBatch = {
  month: '2025-09',
  dailyValues: [
    { day: '2025-09-03', metric: 'steps', value: 8000 },
    { day: '2025-09-03', metric: 'active_kcal', value: 400.5 },
  ],
  bodyMeasurements: [{ metric: 'weight_kg', measuredAt: '2025-09-03T12:10:00.000Z', value: 81.2, sourceName: 'Made-up Scale' }],
  sleepNights: [
    {
      wakeDay: '2025-09-04',
      sleepStart: '2025-09-04T05:00:00.000Z',
      sleepEnd: '2025-09-04T12:30:00.000Z',
      asleepMin: 420,
      coreMin: 250,
      deepMin: 70,
      remMin: 100,
      awakeMin: 30,
    },
  ],
  workouts: [
    {
      externalId: 'xml:made-up-hash-1',
      activityType: 'walking',
      sourceName: 'Made-up Watch',
      startedAt: '2025-09-03T23:00:00.000Z',
      endedAt: '2025-09-03T23:40:00.000Z',
      activeKcal: 150,
      avgHr: 105,
      maxHr: null,
    },
  ],
};
