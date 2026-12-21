export type ActivityKind = 'strength' | 'cardio' | 'other';

/** Apple's workout types, with the names `normalizeActivityType` gives them. */
const CARDIO = new Set([
  'walking',
  'running',
  'hiking',
  'cycling',
  'elliptical',
  'stair_climbing',
  'stairs',
  'rowing',
  'swimming',
  'cardio_dance',
  'social_dance',
  'dance',
  'high_intensity_interval_training',
]);

/** The kind of a workout, from its normalized type. Cardio is a closed list: a new type is other. */
export function activityKind(activityType: string): ActivityKind {
  if (activityType === 'strength') return 'strength';
  return CARDIO.has(activityType) ? 'cardio' : 'other';
}
