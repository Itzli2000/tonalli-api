/** Where a day of Health data came from (tech spec 8.3). Health Auto Export wins over the XML history. */
export type HealthOrigin = 'hae_aggregate' | 'xml_watch';

export type DailyMetric = 'steps' | 'active_kcal' | 'basal_kcal' | 'exercise_min' | 'resting_hr' | 'hrv_sdnn' | 'vo2max';

/** One value per local day (YYYY-MM-DD) and metric. */
export interface DailyValueRow {
  day: string;
  metric: DailyMetric;
  value: number;
}

/** One sample from the scale; local_day is derived from measuredAt. */
export interface BodyMeasurementRow {
  metric: 'weight_kg' | 'body_fat_pct' | 'lean_mass_kg';
  measuredAt: Date;
  value: number;
  sourceName: string;
}

/** One night, dated by the day you wake up (rule 11). Minutes are whole numbers. */
export interface SleepNightRow {
  wakeDay: string;
  sleepStart: Date;
  sleepEnd: Date;
  asleepMin: number;
  coreMin: number | null;
  deepMin: number | null;
  remMin: number | null;
  awakeMin: number | null;
}

/**
 * One workout from Apple Health. `activityType` is already normalized ('strength', 'walking', …),
 * and `sourceName` is the app that wrote it: 'Hevy' marks Health's copy of a Hevy workout (rule 7).
 */
export interface HealthWorkoutRow {
  externalId: string;
  activityType: string;
  sourceName: string;
  startedAt: Date;
  endedAt: Date;
  activeKcal: number | null;
  avgHr: number | null;
  maxHr: number | null;
}

/** Everything one Health body turns into. `ignored` names what was left out (metric names only, never values). */
export interface HealthRows {
  dailyValues: DailyValueRow[];
  bodyMeasurements: BodyMeasurementRow[];
  sleepNights: SleepNightRow[];
  workouts: HealthWorkoutRow[];
  ignored: string[];
}
