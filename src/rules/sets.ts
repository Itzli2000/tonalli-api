import type { HevySetType } from '../hevy/hevy.types';

export interface TrainingSet {
  setType: HevySetType;
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
}

export function workingSets<T extends TrainingSet>(sets: T[]): T[] {
  return sets.filter(({ setType }) => setType !== 'warmup');
}

/**
 * The working set with the highest weight × repetitions, then the heaviest, then the one with most
 * repetitions, then the longest. The last two decide between sets without weight. The first of two
 * equal sets wins.
 */
export function bestSet<T extends TrainingSet>(sets: T[]): T | null {
  // `sort` keeps the order of equal sets.
  const [best] = workingSets(sets).sort(
    (a, b) =>
      (setVolume(b) ?? 0) - (setVolume(a) ?? 0) ||
      (b.weightKg ?? 0) - (a.weightKg ?? 0) ||
      (b.reps ?? 0) - (a.reps ?? 0) ||
      (b.durationS ?? 0) - (a.durationS ?? 0),
  );
  return best ?? null;
}

/** Weight × repetitions of every set, warm-ups included; null when no set has both. */
export function volumeKg(sets: TrainingSet[]): number | null {
  const volumes = sets.flatMap((set) => setVolume(set) ?? []);
  return volumes.length ? volumes.reduce((sum, volume) => sum + volume, 0) : null;
}

function setVolume({ weightKg, reps }: TrainingSet): number | null {
  return weightKg === null || reps === null ? null : weightKg * reps;
}
