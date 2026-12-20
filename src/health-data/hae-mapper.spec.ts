import { aggregatedBody, samplesBody, workoutsBody } from '../../test/fixtures/hae-bodies';
import { InvalidHealthPayloadError } from './hae-date';
import { mapHaeBody } from './hae-mapper';

describe('mapHaeBody', () => {
  it('maps the daily aggregate to one value per metric and the night of sleep', () => {
    const rows = mapHaeBody(aggregatedBody);
    expect(rows.dailyValues).toEqual([
      { day: '2026-12-11', metric: 'steps', value: 9876 },
      { day: '2026-12-11', metric: 'active_kcal', value: 543.2 },
      { day: '2026-12-11', metric: 'basal_kcal', value: expect.closeTo(1750, 0) },
      { day: '2026-12-11', metric: 'exercise_min', value: 42 },
      { day: '2026-12-11', metric: 'resting_hr', value: 58 },
      { day: '2026-12-11', metric: 'hrv_sdnn', value: 41.5 },
      { day: '2026-12-11', metric: 'vo2max', value: 38.2 },
    ]);
    expect(rows.sleepNights).toEqual([
      {
        wakeDay: '2026-12-11',
        sleepStart: new Date('2026-12-11T05:20:00Z'),
        sleepEnd: new Date('2026-12-11T12:50:00Z'),
        asleepMin: 420,
        coreMin: 255,
        deepMin: 60,
        remMin: 105,
        awakeMin: 30,
      },
    ]);
    expect(rows.ignored).toEqual(['walking_speed']);
    expect(rows.bodyMeasurements).toEqual([]);
    expect(rows.workouts).toEqual([]);
  });

  it('keeps every weigh-in with its time', () => {
    const rows = mapHaeBody(samplesBody);
    expect(rows.bodyMeasurements).toEqual([
      { metric: 'weight_kg', measuredAt: new Date('2026-12-11T12:05:12Z'), value: 80.1, sourceName: 'Made-up Scale' },
      { metric: 'weight_kg', measuredAt: new Date('2026-12-12T03:30:00Z'), value: 80.9, sourceName: 'Made-up Scale' },
      { metric: 'body_fat_pct', measuredAt: new Date('2026-12-11T12:05:12Z'), value: 24.3, sourceName: 'Made-up Scale' },
      { metric: 'lean_mass_kg', measuredAt: new Date('2026-12-11T12:05:12Z'), value: 60.6, sourceName: 'Made-up Scale' },
    ]);
  });

  it('maps workouts by activity type, not by their localized name', () => {
    const [hevyCopy, dance] = mapHaeBody(workoutsBody).workouts;
    expect(hevyCopy).toEqual({
      externalId: 'MADE-UP-HEALTH-ID-1',
      activityType: 'strength',
      sourceName: 'Hevy',
      startedAt: new Date('2026-12-11T13:00:00Z'),
      endedAt: new Date('2026-12-11T14:05:00Z'),
      activeKcal: expect.closeTo(250, 0),
      avgHr: 112,
      maxHr: 151,
    });
    expect(dance).toMatchObject({ activityType: 'cardio_dance', activeKcal: null, avgHr: 128, maxHr: null });
  });

  it('an energy metric in an unknown unit is ignored, not stored wrong', () => {
    const body = { data: { metrics: [{ name: 'active_energy', units: 'Cal/s', data: [{ date: '2026-12-11 12:00:00 am -0600', qty: 1 }] }] } };
    const rows = mapHaeBody(body);
    expect(rows.dailyValues).toEqual([]);
    expect(rows.ignored).toEqual(['active_energy (Cal/s)']);
  });

  it('an empty data object gives no rows; other top-level keys are ignored', () => {
    expect(mapHaeBody({ data: { medications: [] } })).toEqual({
      dailyValues: [],
      bodyMeasurements: [],
      sleepNights: [],
      workouts: [],
      ignored: [],
    });
  });

  it('throws InvalidHealthPayloadError when the shape is wrong', () => {
    const bad = [
      null,
      {},
      { data: 'x' },
      { data: { metrics: 'x' } },
      { data: { metrics: [{ name: 'step_count', units: 'count', data: 'x' }] } },
      { data: { metrics: [{ name: 'step_count', units: 'count', data: [{ date: 'yesterday', qty: 1 }] }] } },
      { data: { metrics: [{ name: 'step_count', units: 'count', data: [{ date: '2026-12-11 12:00:00 am -0600', qty: '1' }] }] } },
      { data: { workouts: [{ id: 'x' }] } },
    ];
    for (const body of bad) expect(() => mapHaeBody(body)).toThrow(InvalidHealthPayloadError);
  });
});
