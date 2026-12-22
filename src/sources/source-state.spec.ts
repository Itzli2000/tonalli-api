import { BEHIND_AFTER_MS, isStaleOnHome, type SourceName, type SourceRow, sourceState } from './source-state';

// Made-up instants.
const NOW = new Date('2026-12-22T05:30:00Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const ago = (ms: number) => new Date(NOW.getTime() - ms);

const row = (source: SourceName, values: Partial<SourceRow> = {}): SourceRow => ({
  source,
  lastDataAt: null,
  lastRunAt: null,
  lastError: null,
  lastErrorAt: null,
  ...values,
});

/** What each source is judged by (D6). */
const JUDGED_BY = { health: 'lastDataAt', hevy: 'lastRunAt', renpho: 'lastDataAt' } as const;
const SOURCES: SourceName[] = ['health', 'hevy', 'renpho'];

it('gives Health 36 hours, Hevy 24 and the scale 45 days', () => {
  expect(BEHIND_AFTER_MS).toEqual({ health: 36 * HOUR, hevy: 24 * HOUR, renpho: 45 * 24 * HOUR });
});

describe.each(SOURCES)('sourceState of %s', (source) => {
  const field = JUDGED_BY[source];
  const other = field === 'lastDataAt' ? 'lastRunAt' : 'lastDataAt';
  const limit = BEHIND_AFTER_MS[source];

  it('is never without a row, or with every field null', () => {
    expect(sourceState(null, NOW)).toBe('never');
    expect(sourceState(row(source), NOW)).toBe('never');
  });

  it('is ok exactly at its limit and behind one minute past it', () => {
    expect(sourceState(row(source, { [field]: ago(limit) }), NOW)).toBe('ok');
    expect(sourceState(row(source, { [field]: ago(limit + MINUTE) }), NOW)).toBe('behind');
  });

  it(`is judged by ${field}, not by ${other}`, () => {
    const old = ago(limit + MINUTE);
    expect(sourceState(row(source, { [field]: NOW, [other]: old }), NOW)).toBe('ok');
    expect(sourceState(row(source, { [field]: old, [other]: NOW }), NOW)).toBe('behind');
    expect(sourceState(row(source, { [other]: NOW }), NOW)).toBe('behind');
  });

  // Success clears the error, so a stored one is the latest news whatever the dates say.
  it('is error with an error newer or older than the last data', () => {
    const failed = { lastError: 'INVALID_PAYLOAD', lastErrorAt: ago(HOUR) };
    expect(sourceState(row(source, { ...failed, [field]: ago(2 * HOUR) }), NOW)).toBe('error');
    expect(sourceState(row(source, { ...failed, [field]: NOW }), NOW)).toBe('error');
    expect(sourceState(row(source, failed), NOW)).toBe('error');
  });

  it('is not error for the date of an error already cleared', () => {
    expect(sourceState(row(source, { [field]: NOW, lastErrorAt: ago(HOUR) }), NOW)).toBe('ok');
    expect(sourceState(row(source, { lastErrorAt: ago(HOUR) }), NOW)).toBe('behind');
  });
});

describe('isStaleOnHome', () => {
  it('takes Health after 36 hours without data, not for an error', () => {
    expect(isStaleOnHome(row('health', { lastDataAt: ago(36 * HOUR) }), NOW)).toBe(false);
    expect(isStaleOnHome(row('health', { lastDataAt: ago(36 * HOUR + MINUTE) }), NOW)).toBe(true);
    expect(isStaleOnHome(row('health', { lastDataAt: NOW, lastError: 'INTERNAL' }), NOW)).toBe(false);
  });

  it('takes Hevy with an error or without a run in 24 hours, not for its data', () => {
    expect(isStaleOnHome(row('hevy', { lastRunAt: ago(24 * HOUR) }), NOW)).toBe(false);
    expect(isStaleOnHome(row('hevy', { lastRunAt: ago(24 * HOUR + MINUTE) }), NOW)).toBe(true);
    expect(isStaleOnHome(row('hevy', { lastRunAt: NOW, lastError: 'HEVY_UNAVAILABLE' }), NOW)).toBe(true);
    expect(isStaleOnHome(row('hevy', { lastRunAt: NOW, lastDataAt: ago(240 * HOUR) }), NOW)).toBe(false);
  });

  it('never takes the scale (D7)', () => {
    const worst = row('renpho', { lastDataAt: ago(400 * 24 * HOUR), lastError: 'INVALID_PAYLOAD' });
    expect(isStaleOnHome(worst, NOW)).toBe(false);
  });

  // Where the two differ: Inicio's mark says something broke, so what never arrived is not in it.
  it.each(SOURCES)('leaves out %s when it was never received, which sourceState calls never', (source) => {
    expect(sourceState(row(source), NOW)).toBe('never');
    expect(isStaleOnHome(row(source), NOW)).toBe(false);
  });

  it('leaves out Health that only ever failed, which sourceState calls error', () => {
    const failed = row('health', { lastError: 'INVALID_PAYLOAD', lastErrorAt: NOW });
    expect(sourceState(failed, NOW)).toBe('error');
    expect(isStaleOnHome(failed, NOW)).toBe(false);
  });
});
