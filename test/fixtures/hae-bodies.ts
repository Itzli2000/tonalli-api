// Made-up Health Auto Export bodies (JSON v2). The shapes follow a real export; no value is real.
// Note the U+202F narrow no-break space before am/pm, as Health Auto Export sends it.
const NNBSP = '\u202f';
const at = (date: string, time: string, ampm: 'am' | 'pm') => `${date} ${time}${NNBSP}${ampm} -0600`;
const watch = 'Made-up Watch';

/** The daily aggregated automation: one point per metric and day. */
export const aggregatedBody = {
  data: {
    metrics: [
      { name: 'step_count', units: 'count', data: [{ date: at('2026-12-11', '12:00:00', 'am'), qty: 9876, source: `${watch}|Made-up Phone` }] },
      { name: 'active_energy', units: 'kcal', data: [{ date: at('2026-12-11', '12:00:00', 'am'), qty: 543.2, source: watch }] },
      { name: 'basal_energy_burned', units: 'kJ', data: [{ date: at('2026-12-11', '12:00:00', 'am'), qty: 7322, source: watch }] },
      { name: 'apple_exercise_time', units: 'min', data: [{ date: at('2026-12-11', '12:00:00', 'am'), qty: 42, source: watch }] },
      { name: 'resting_heart_rate', units: 'count/min', data: [{ date: at('2026-12-11', '12:00:00', 'am'), qty: 58, source: watch }] },
      { name: 'heart_rate_variability', units: 'ms', data: [{ date: at('2026-12-11', '12:00:00', 'am'), qty: 41.5, source: watch }] },
      { name: 'vo2_max', units: 'ml/(kg·min)', data: [{ date: at('2026-12-11', '12:00:00', 'am'), qty: 38.2, source: watch }] },
      {
        name: 'sleep_analysis',
        units: 'hr',
        data: [
          {
            date: at('2026-12-11', '12:00:00', 'am'),
            sleepStart: at('2026-12-10', '11:20:00', 'pm'),
            sleepEnd: at('2026-12-11', '6:50:00', 'am'),
            inBedStart: at('2026-12-10', '11:20:00', 'pm'),
            inBedEnd: at('2026-12-11', '6:50:00', 'am'),
            totalSleep: 7.0,
            core: 4.25,
            deep: 1.0,
            rem: 1.75,
            awake: 0.5,
            asleep: 0,
            inBed: 0,
            source: watch,
          },
        ],
      },
      { name: 'walking_speed', units: 'km/hr', data: [{ date: at('2026-12-11', '12:00:00', 'am'), qty: 4.1, source: watch }] },
    ],
  },
};

/** The non-aggregated automation: weigh-ins from the scale. */
export const samplesBody = {
  data: {
    metrics: [
      {
        name: 'weight_body_mass',
        units: 'kg',
        data: [
          { date: at('2026-12-11', '6:05:12', 'am'), qty: 80.1, source: 'Made-up Scale' },
          { date: at('2026-12-11', '9:30:00', 'pm'), qty: 80.9, source: 'Made-up Scale' },
        ],
      },
      { name: 'body_fat_percentage', units: '%', data: [{ date: at('2026-12-11', '6:05:12', 'am'), qty: 24.3, source: 'Made-up Scale' }] },
      { name: 'lean_body_mass', units: 'kg', data: [{ date: at('2026-12-11', '6:05:12', 'am'), qty: 60.6, source: 'Made-up Scale' }] },
    ],
  },
};

/** The workouts automation: Health's copy of a Hevy workout and a dance class. */
export const workoutsBody = {
  data: {
    workouts: [
      {
        id: 'MADE-UP-HEALTH-ID-1',
        name: 'Entrenamiento de Fuerza Tradicional',
        start: at('2026-12-11', '7:00:00', 'am'),
        end: at('2026-12-11', '8:05:00', 'am'),
        source: { name: 'Hevy', identifier: 'made.up.hevy' },
        activities: [{ activityType: 'traditional_strength_training', activityTypeCode: 50 }],
        activeEnergyBurned: { qty: 1046, units: 'kJ' },
        avgHeartRate: { qty: 112, units: 'bpm' },
        maxHeartRate: { qty: 151, units: 'bpm' },
      },
      {
        id: 'MADE-UP-HEALTH-ID-2',
        name: 'Cardio Dance',
        start: at('2026-12-11', '7:30:00', 'pm'),
        end: at('2026-12-11', '8:15:00', 'pm'),
        source: { name: watch, identifier: 'made.up.watch' },
        activities: [{ activityType: 'cardio_dance', activityTypeCode: 77 }],
        activeEnergyBurned: null,
        avgHeartRate: { qty: 128, units: 'bpm' },
      },
    ],
  },
};
