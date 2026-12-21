const MAX_REPS = 15;

/**
 * The most weight one could lift once, estimated from a set (Epley). null outside 1 to 15
 * repetitions: with more, the formula promises too much.
 */
export function epley(weightKg: number, reps: number): number | null {
  return reps >= 1 && reps <= MAX_REPS ? weightKg * (1 + reps / 30) : null;
}
