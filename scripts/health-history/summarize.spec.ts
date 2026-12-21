import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { mapHistoryBatch } from '../../src/health-data/history-mapper';
import { readExport } from './read-export';
import { HistorySummarizer } from './summarize';

const FIXTURE = join(__dirname, 'fixtures', 'mini-export.xml');

async function summarize(from = '2025-09-03', until = '2026-12-17', weighInsFrom?: string) {
  const summarizer = new HistorySummarizer({ from, until, weighInsFrom });
  await readExport(createReadStream(FIXTURE), summarizer);
  return summarizer;
}

async function month(name: string) {
  const batch = (await summarize()).batches().find((b) => b.month === name);
  if (!batch) throw new Error(`no batch for ${name}`);
  return batch;
}

describe('HistorySummarizer over the XML export', () => {
  it('splits the batches by month, in order, and each one passes the API mapper', async () => {
    const batches = (await summarize()).batches();

    expect(batches.map((b) => b.month)).toEqual(['2026-01', '2026-02']);
    for (const batch of batches) expect(() => mapHistoryBatch(batch)).not.toThrow();
  });

  it('adds up watch steps on a day and ignores the iPhone', async () => {
    const { dailyValues } = await month('2026-01');

    expect(dailyValues).toContainEqual({ day: '2026-01-10', metric: 'steps', value: 500 });
  });

  it('cuts days in Mexico City: 23:30 on January 31 stays in January', async () => {
    const { dailyValues } = await month('2026-01');

    expect(dailyValues).toContainEqual({ day: '2026-01-31', metric: 'active_kcal', value: 1.5 });
  });

  it('averages heart rate variability over the day', async () => {
    const { dailyValues } = await month('2026-01');

    expect(dailyValues).toContainEqual({ day: '2026-01-10', metric: 'hrv_sdnn', value: 50 });
  });

  it('takes resting heart rate and VO2max without a device, but not from another device', async () => {
    const { dailyValues } = await month('2026-01');

    expect(dailyValues).toContainEqual({ day: '2026-01-10', metric: 'resting_hr', value: 60 });
    expect(dailyValues).toContainEqual({ day: '2026-01-10', metric: 'vo2max', value: 40 });
  });

  it('counts the records it drops for having no device, so they are not lost in silence', async () => {
    expect([...(await summarize()).ignored()]).toEqual([['StepCount without device', 1]]);
    expect((await summarize('2026-02-01')).ignored().size).toBe(0);
  });

  it('ignores types outside the table', async () => {
    const { dailyValues } = await month('2026-01');

    expect(dailyValues.map((v) => v.metric).sort()).toEqual(['active_kcal', 'hrv_sdnn', 'resting_hr', 'steps', 'vo2max']);
  });

  it('keeps every scale sample, with body fat as a percentage', async () => {
    const { bodyMeasurements } = await month('2026-02');

    expect(bodyMeasurements).toEqual([
      { metric: 'weight_kg', measuredAt: '2026-02-02T13:00:00.000Z', value: 70.5, sourceName: 'Made-up Scale' },
      { metric: 'body_fat_pct', measuredAt: '2026-02-02T13:00:00.000Z', value: 20.5, sourceName: 'Made-up Scale' },
    ]);
  });

  it('builds a night from the stages ending before 18:00, without InBed', async () => {
    const { sleepNights } = await month('2026-01');

    expect(sleepNights).toContainEqual({
      wakeDay: '2026-01-11',
      sleepStart: '2026-01-11T05:00:00.000Z',
      sleepEnd: '2026-01-11T12:10:00.000Z',
      asleepMin: 420,
      coreMin: 180,
      deepMin: 60,
      remMin: 180,
      awakeMin: 10,
    });
  });

  it('gives sleep ending at 23:50 to the next day', async () => {
    const { sleepNights } = await month('2026-01');

    expect(sleepNights.find((n) => n.wakeDay === '2026-01-12')).toMatchObject({ asleepMin: 30, coreMin: 30 });
    expect(sleepNights).toHaveLength(2);
  });

  it("maps Health's copy of a Hevy workout to strength, with a stable external id", async () => {
    const [first, second] = [(await month('2026-01')).workouts, (await month('2026-01')).workouts];

    expect(first).toEqual([
      {
        externalId: expect.stringMatching(/^xml:[0-9a-f]{32}$/),
        activityType: 'strength',
        sourceName: 'Hevy',
        startedAt: '2026-01-11T00:00:00.000Z',
        endedAt: '2026-01-11T01:00:00.000Z',
        activeKcal: 250,
        avgHr: null,
        maxHr: null,
      },
    ]);
    expect(second[0].externalId).toBe(first[0].externalId);
  });

  it('reads energy and heart rate from the workout statistics', async () => {
    const { workouts } = await month('2026-02');

    expect(workouts[0]).toMatchObject({ activityType: 'walking', activeKcal: 120, avgHr: 110, maxHr: 130 });
  });

  it('skips and counts days outside [from, until]', async () => {
    const summarizer = await summarize('2026-02-01', '2026-12-17');

    expect(summarizer.batches().map((b) => b.month)).toEqual(['2026-02']);
    // 2026-01-10, -11, -12, -31 before `from`; 2026-12-18 after `until`.
    expect(summarizer.skippedDays()).toBe(5);
  });

  it('leaves out weigh-ins before `from` when weighInsFrom is not given', async () => {
    const batch = (await summarize('2026-02-03')).batches().find((b) => b.month === '2026-02');

    expect(batch?.bodyMeasurements).toEqual([]);
  });

  it('takes weigh-ins from weighInsFrom, earlier than the watch metrics', async () => {
    const batch = (await summarize('2026-02-03', '2026-12-17', '2026-02-01')).batches().find((b) => b.month === '2026-02');

    expect(batch?.bodyMeasurements.map((m) => m.metric)).toEqual(['weight_kg', 'body_fat_pct']);
  });

  it('keeps watch metrics, sleep and workouts at `from` when weighInsFrom is earlier', async () => {
    // January has steps, sleep and a workout but no weigh-in: with `from` in February it stays out.
    const summarizer = await summarize('2026-02-01', '2026-12-17', '2026-01-01');

    expect(summarizer.batches().map((b) => b.month)).toEqual(['2026-02']);
    expect(summarizer.skippedDays()).toBe(5);
  });
});
