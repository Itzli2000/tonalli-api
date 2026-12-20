const KJ_PER_KCAL = 4.184;

/** Energy in kcal, or null for a unit we do not know (better ignored than stored wrong). */
export function toKcal(qty: number, unit: string): number | null {
  if (unit === 'kcal') return qty;
  if (unit === 'kJ') return qty / KJ_PER_KCAL;
  return null;
}

const STRENGTH = new Set(['traditional_strength_training', 'functional_strength_training']);

/**
 * One name per workout type, whatever the source: Health Auto Export sends `cardio_dance`, the XML
 * `HKWorkoutActivityTypeCardioDance`. Strength becomes `strength`, the value Hevy workouts use, so
 * the two copies of a Hevy workout can be matched (rule 7).
 */
export function normalizeActivityType(raw: string): string {
  const snake = raw
    .replace(/^HKWorkoutActivityType/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase();
  return STRENGTH.has(snake) ? 'strength' : snake;
}
