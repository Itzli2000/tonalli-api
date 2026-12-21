export type MuscleGroup = 'legs' | 'back' | 'chest' | 'shoulders' | 'arms' | 'core' | 'other';

/** Hevy's names. Its other four (cardio, neck, full_body, other) belong to no group of the app. */
const GROUP_OF = new Map<string, MuscleGroup>([
  ['quadriceps', 'legs'],
  ['hamstrings', 'legs'],
  ['glutes', 'legs'],
  ['calves', 'legs'],
  ['abductors', 'legs'],
  ['adductors', 'legs'],
  ['lats', 'back'],
  ['upper_back', 'back'],
  ['lower_back', 'back'],
  ['traps', 'back'],
  ['chest', 'chest'],
  ['shoulders', 'shoulders'],
  ['biceps', 'arms'],
  ['triceps', 'arms'],
  ['forearms', 'arms'],
  ['abdominals', 'core'],
]);

export function muscleGroup(muscle: string): MuscleGroup {
  return GROUP_OF.get(muscle) ?? 'other';
}

/**
 * What one set adds to each group: 1 to the group of the primary muscle and 0.5 to the others.
 * A group counts once, however many of its muscles work: it was one set, not two.
 */
export function setShares(primary: string, secondary: string[]): Map<MuscleGroup, number> {
  const shares = new Map(secondary.map((muscle) => [muscleGroup(muscle), 0.5]));
  // Last, so it replaces the 0.5 of a secondary muscle in the same group.
  return shares.set(muscleGroup(primary), 1);
}
