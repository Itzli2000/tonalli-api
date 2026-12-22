/** The state of a data source (tech spec 8.5, M8 design D6 and D7), computed on read from its row of source_status. */
export type SourceName = 'health' | 'hevy' | 'renpho';

export type SourceState = 'ok' | 'behind' | 'error' | 'never';

export interface SourceRow {
  source: SourceName;
  lastDataAt: Date | null;
  lastRunAt: Date | null;
  lastError: string | null;
  lastErrorAt: Date | null;
}

const HOUR_MS = 3_600_000;

export const BEHIND_AFTER_MS: Record<SourceName, number> = {
  health: 36 * HOUR_MS,
  hevy: 24 * HOUR_MS,
  renpho: 45 * 24 * HOUR_MS,
};

export function sourceState(row: SourceRow | null, now: Date): SourceState {
  if (!row || (!row.lastDataAt && !row.lastRunAt && !row.lastError && !row.lastErrorAt)) return 'never';
  // A success clears the error, so a stored one is always the latest news.
  if (row.lastError) return 'error';
  // Hevy is judged by its sync, because nobody trains every day; the others, by the data received.
  const last = row.source === 'hevy' ? row.lastRunAt : row.lastDataAt;
  return !last || isOlderThanLimit(row.source, last, now) ? 'behind' : 'ok';
}

/**
 * The mark in Inicio: something automatic broke. Unlike `sourceState`, a source never received is not
 * in it, Health is not for an error alone, and the scale never is (D7).
 */
export function isStaleOnHome(row: SourceRow, now: Date): boolean {
  const { source, lastDataAt, lastRunAt, lastError } = row;
  if (source === 'health') return lastDataAt !== null && isOlderThanLimit(source, lastDataAt, now);
  if (source === 'hevy') return lastError !== null || (lastRunAt !== null && isOlderThanLimit(source, lastRunAt, now));
  return false;
}

function isOlderThanLimit(source: SourceName, at: Date, now: Date): boolean {
  return now.getTime() - at.getTime() > BEHIND_AFTER_MS[source];
}
