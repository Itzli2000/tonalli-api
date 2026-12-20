import { historyBatch } from '../../test/fixtures/history-batch';
import { InvalidHealthPayloadError } from './hae-date';
import { mapHistoryBatch } from './history-mapper';

describe('mapHistoryBatch', () => {
  it('maps a batch to rows, with dates as Date', () => {
    const rows = mapHistoryBatch(historyBatch);
    expect(rows.dailyValues).toEqual(historyBatch.dailyValues);
    expect(rows.bodyMeasurements).toEqual([
      { metric: 'weight_kg', measuredAt: new Date('2025-09-03T12:10:00Z'), value: 81.2, sourceName: 'Made-up Scale' },
    ]);
    expect(rows.sleepNights[0]).toMatchObject({ wakeDay: '2025-09-04', sleepStart: new Date('2025-09-04T05:00:00Z'), asleepMin: 420 });
    expect(rows.workouts[0]).toMatchObject({ externalId: 'xml:made-up-hash-1', startedAt: new Date('2025-09-03T23:00:00Z'), maxHr: null });
    expect(rows.ignored).toEqual([]);
  });

  it('throws InvalidHealthPayloadError when anything is off', () => {
    const bad: unknown[] = [
      null,
      { ...historyBatch, month: '2025-9' },
      { ...historyBatch, dailyValues: undefined },
      { ...historyBatch, dailyValues: [{ day: '2025-10-01', metric: 'steps', value: 1 }] }, // outside the month
      { ...historyBatch, dailyValues: [{ day: '2025-09-03', metric: 'weight', value: 1 }] }, // unknown metric
      { ...historyBatch, dailyValues: [{ day: '2025-09-03', metric: 'steps', value: '1' }] },
      { ...historyBatch, bodyMeasurements: [{ ...historyBatch.bodyMeasurements[0], measuredAt: 'yesterday' }] },
      { ...historyBatch, sleepNights: [{ ...historyBatch.sleepNights[0], wakeDay: '2025-08-31' }] },
      { ...historyBatch, sleepNights: [{ ...historyBatch.sleepNights[0], asleepMin: 1.5 }] },
      { ...historyBatch, workouts: [{ ...historyBatch.workouts[0], externalId: 7 }] },
    ];
    for (const body of bad) expect(() => mapHistoryBatch(body)).toThrow(InvalidHealthPayloadError);
  });
});
