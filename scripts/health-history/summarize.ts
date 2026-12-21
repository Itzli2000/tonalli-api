import { createHash } from 'node:crypto';
import { toLocalDay } from '../../src/common/local-day';
import { normalizeActivityType, toKcal } from '../../src/health-data/hae-units';
import type { HistoryBatchDto } from '../../src/health-data/history-batch.dto';
import type { BodyMeasurementRow, DailyMetric } from '../../src/health-data/health-rows';

/** The attributes of one XML element, as sax gives them. */
export type XmlAttributes = Record<string, string>;
type Batch = HistoryBatchDto;
type Night = Batch['sleepNights'][number];

const QUANTITY = 'HKQuantityTypeIdentifier';
// Daily metrics, watch only (rule 2). Energy goes through toKcal; the rest must come in the expected unit.
// `deviceOptional`: only the watch produces these two, but the export leaves `device` out of all the resting
// heart rate records and of VO2max before 2026-09-20. For the others, no device means it is not the watch.
const DAILY: Record<string, { metric: DailyMetric; unit: string | null; how: 'sum' | 'average'; deviceOptional?: true }> = {
  StepCount: { metric: 'steps', unit: 'count', how: 'sum' },
  ActiveEnergyBurned: { metric: 'active_kcal', unit: null, how: 'sum' },
  BasalEnergyBurned: { metric: 'basal_kcal', unit: null, how: 'sum' },
  AppleExerciseTime: { metric: 'exercise_min', unit: 'min', how: 'sum' },
  RestingHeartRate: { metric: 'resting_hr', unit: 'count/min', how: 'average', deviceOptional: true },
  HeartRateVariabilitySDNN: { metric: 'hrv_sdnn', unit: 'ms', how: 'average' },
  VO2Max: { metric: 'vo2max', unit: 'mL/min·kg', how: 'average', deviceOptional: true },
};
// Body measurements come from the scale's app, so any source counts. The XML sends body fat as 0-1.
const BODY: Record<string, { metric: BodyMeasurementRow['metric']; unit: string; factor: number }> = {
  BodyMass: { metric: 'weight_kg', unit: 'kg', factor: 1 },
  BodyFatPercentage: { metric: 'body_fat_pct', unit: '%', factor: 100 },
  LeanBodyMass: { metric: 'lean_mass_kg', unit: 'kg', factor: 1 },
};
// Only the watch writes sleep stages; the iPhone writes InBed. Sleep records carry no `device`
// attribute in the export, so the stage itself is what tells the watch apart.
const SLEEP_STAGES: Record<string, 'core' | 'deep' | 'rem' | 'unspecified' | 'awake'> = {
  HKCategoryValueSleepAnalysisAsleepCore: 'core',
  HKCategoryValueSleepAnalysisAsleepDeep: 'deep',
  HKCategoryValueSleepAnalysisAsleepREM: 'rem',
  HKCategoryValueSleepAnalysisAsleepUnspecified: 'unspecified',
  HKCategoryValueSleepAnalysisAwake: 'awake',
};
const NIGHT_ENDS_BEFORE_HOUR = 18;

const hourFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', hour: 'numeric', hourCycle: 'h23' });

/** XML dates look like `2026-01-31 23:30:00 -0600`. */
export function parseXmlDate(text: string): Date {
  const match = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/.exec(text);
  if (!match) throw new Error(`unexpected XML date: ${text}`);
  return new Date(`${match[1]}T${match[2]}${match[3]}:${match[4]}`);
}

function nextDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

/** A night belongs to the day you wake up: sleep ending before 18:00 is that day's, later is the next day's. */
function wakeDay(end: Date): string {
  const day = toLocalDay(end);
  return Number(hourFormatter.format(end)) < NIGHT_ENDS_BEFORE_HOUR ? day : nextDay(day);
}

interface NightTotals {
  start: Date;
  end: Date;
  ms: Record<'core' | 'deep' | 'rem' | 'unspecified' | 'awake', number>;
}

const minutes = (ms: number) => Math.round(ms / 60_000);

/**
 * Summarizes the Apple Health XML export, one element at a time, into the monthly batches that
 * POST /ingest/health-history takes (M5 plan, Task 6). It never sees the file, only attributes,
 * so it can be tested without sax and holds one small total per day, not the records.
 */
export class HistorySummarizer {
  private readonly daily = new Map<string, { sum: number; count: number; how: 'sum' | 'average' }>();
  private readonly body: (Batch['bodyMeasurements'][number] & { day: string })[] = [];
  private readonly nights = new Map<string, NightTotals>();
  private readonly workouts: (Batch['workouts'][number] & { day: string })[] = [];
  private readonly skipped = new Set<string>();
  private readonly ignoredRecords = new Map<string, number>();

  /**
   * `from` is the first day of the watch metrics, sleep and workouts. Weigh-ins come from the scale,
   * not the watch, so they can start earlier: `weighInsFrom`, which defaults to `from`.
   */
  constructor(private readonly opts: { from: string; until: string; weighInsFrom?: string }) {}

  record(attrs: XmlAttributes): void {
    if (attrs.type === 'HKCategoryTypeIdentifierSleepAnalysis') return this.sleep(attrs);
    if (!attrs.type?.startsWith(QUANTITY)) return;
    const name = attrs.type.slice(QUANTITY.length);
    const start = parseXmlDate(attrs.startDate);
    const value = Number(attrs.value);

    const body = BODY[name];
    if (body) {
      if (attrs.unit !== body.unit) return this.ignoreUnit(name, attrs.unit);
      const day = toLocalDay(start);
      if (!this.inRange(day, this.opts.weighInsFrom ?? this.opts.from)) return;
      this.body.push({
        day,
        metric: body.metric,
        measuredAt: start.toISOString(),
        value: Math.round(value * body.factor * 1000) / 1000,
        sourceName: attrs.sourceName,
      });
      return;
    }

    const daily = DAILY[name];
    if (!daily) return;
    if (!attrs.device && !daily.deviceOptional) return this.ignoreWithoutDevice(name, toLocalDay(start));
    if (attrs.device && !attrs.device.includes('model:Watch')) return;
    const amount = daily.unit === null ? toKcal(value, attrs.unit) : attrs.unit === daily.unit ? value : null;
    if (amount === null) return this.ignoreUnit(name, attrs.unit);
    const day = toLocalDay(start);
    if (!this.inRange(day)) return;
    const key = `${day}|${daily.metric}`;
    const total = this.daily.get(key) ?? { sum: 0, count: 0, how: daily.how };
    total.sum += amount;
    total.count += 1;
    this.daily.set(key, total);
  }

  workout(attrs: XmlAttributes, statistics: XmlAttributes[]): void {
    const start = parseXmlDate(attrs.startDate);
    const day = toLocalDay(start);
    if (!this.inRange(day)) return;
    const stat = (type: string) => statistics.find((s) => s.type === `${QUANTITY}${type}`);
    const energy = stat('ActiveEnergyBurned');
    const heart = stat('HeartRate');
    // XML workouts have no id: hash what does not change between exports (tech spec changes, M5 plan).
    const hash = createHash('sha256').update(`${attrs.workoutActivityType}|${attrs.startDate}|${attrs.sourceName}`).digest('hex');
    this.workouts.push({
      day,
      externalId: `xml:${hash.slice(0, 32)}`,
      activityType: normalizeActivityType(attrs.workoutActivityType),
      sourceName: attrs.sourceName,
      startedAt: start.toISOString(),
      endedAt: parseXmlDate(attrs.endDate).toISOString(),
      activeKcal: energy?.sum ? toKcal(Number(energy.sum), energy.unit) : null,
      avgHr: heart?.average ? Number(heart.average) : null,
      maxHr: heart?.maximum ? Number(heart.maximum) : null,
    });
  }

  batches(): Batch[] {
    const months = new Map<string, Batch>();
    const batchFor = (day: string) => {
      const month = day.slice(0, 7);
      if (!months.has(month)) months.set(month, { month, dailyValues: [], bodyMeasurements: [], sleepNights: [], workouts: [] });
      return months.get(month) as Batch;
    };

    for (const [key, total] of this.daily) {
      const [day, metric] = key.split('|');
      batchFor(day).dailyValues.push({ day, metric, value: total.how === 'sum' ? total.sum : total.sum / total.count });
    }
    for (const { day, ...row } of this.body) batchFor(day).bodyMeasurements.push(row);
    for (const [day, night] of this.nights) batchFor(day).sleepNights.push(this.toNight(day, night));
    for (const { day, ...row } of this.workouts) batchFor(day).workouts.push(row);

    return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
  }

  /** Distinct local days that fell outside [from, until] (or [weighInsFrom, until] for weigh-ins) and were left out. */
  skippedDays(): number {
    return this.skipped.size;
  }

  /** What was dropped and how many records: `<type> <unit>` (not the expected unit) or `<type> without device`. */
  ignored(): ReadonlyMap<string, number> {
    return this.ignoredRecords;
  }

  private sleep(attrs: XmlAttributes): void {
    const stage = SLEEP_STAGES[attrs.value];
    if (!stage) return;
    const start = parseXmlDate(attrs.startDate);
    const end = parseXmlDate(attrs.endDate);
    const day = wakeDay(end);
    if (!this.inRange(day)) return;
    const night = this.nights.get(day) ?? { start, end, ms: { core: 0, deep: 0, rem: 0, unspecified: 0, awake: 0 } };
    if (start < night.start) night.start = start;
    if (end > night.end) night.end = end;
    night.ms[stage] += end.getTime() - start.getTime();
    this.nights.set(day, night);
  }

  private toNight(day: string, { start, end, ms }: NightTotals): Night {
    // Older watches only wrote "asleep, unspecified": then the stages are unknown, not zero.
    const staged = ms.core + ms.deep + ms.rem > 0;
    const stage = (value: number) => (staged ? minutes(value) : null);
    return {
      wakeDay: day,
      sleepStart: start.toISOString(),
      sleepEnd: end.toISOString(),
      asleepMin: minutes(ms.core + ms.deep + ms.rem + ms.unspecified),
      coreMin: stage(ms.core),
      deepMin: stage(ms.deep),
      remMin: stage(ms.rem),
      awakeMin: stage(ms.awake),
    };
  }

  private inRange(day: string, from = this.opts.from): boolean {
    if (day >= from && day <= this.opts.until) return true;
    this.skipped.add(day);
    return false;
  }

  private ignoreUnit(name: string, unit: string): void {
    this.countIgnored(`${name} ${unit}`);
  }

  private ignoreWithoutDevice(name: string, day: string): void {
    if (day >= this.opts.from && day <= this.opts.until) this.countIgnored(`${name} without device`);
  }

  private countIgnored(what: string): void {
    this.ignoredRecords.set(what, (this.ignoredRecords.get(what) ?? 0) + 1);
  }
}
