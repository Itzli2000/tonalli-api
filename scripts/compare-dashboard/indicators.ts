import type { HomeIndicatorsDto } from '../../src/reports/home.dto';
import { diffPct } from './compare';

type Key = keyof HomeIndicatorsDto;
/** The dashboard's figures, under the API's names and units; null is "the dashboard does not show it". */
export type Expected = Record<Key, number | null>;

const KEYS: Key[] = ['weight', 'bodyFat', 'energy', 'sleep', 'steps', 'strength'];
const MAX_PCT = 1;

/** Reads the JSON with the dashboard's figures. Its errors never repeat what the file says. */
export function parseExpected(text: string): Expected {
  const figures = parseObject(text);
  for (const key of Object.keys(figures)) {
    // A figure typed in the wrong place would be a key, so its digits are hidden.
    if (!KEYS.includes(key as Key)) {
      throw new Error(`unknown key "${key.replace(/\d/g, '#')}"; the keys are ${KEYS.join(', ')}`);
    }
  }
  const figure = (key: Key): number | null => {
    const value = figures[key] ?? null;
    if (value !== null && !(typeof value === 'number' && Number.isFinite(value) && value >= 0)) {
      throw new Error(`${key} must be a number, 0 or more, or null`);
    }
    return value;
  };
  return Object.fromEntries(KEYS.map((key) => [key, figure(key)])) as Expected;
}

function parseObject(text: string): Record<string, unknown> {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    // JSON.parse's own message quotes the file, so it is replaced below.
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('the expected file must be a JSON object like { "weight": <number>, ... }');
  }
  return parsed as Record<string, unknown>;
}

/** One line per indicator and a total: percentages only, never a value. */
export function compareIndicators(
  ours: Record<Key, { value: number | null; unit: string }>,
  expected: Expected,
): string[] {
  let within = 0;
  let over = 0;
  const lines = KEYS.map((key) => {
    const { value, unit } = ours[key];
    const their = expected[key];
    const name = `${key} (${unit})`.padEnd(20);
    if (their === null) return `${name} not compared: no dashboard figure`;
    if (value === null) return `${name} not compared: Tonalli has no data`;
    // Judged as printed, so a line never says "1.00%, over 1%".
    const pct = diffPct(value, their).toFixed(2);
    const isWithin = Number(pct) <= MAX_PCT;
    if (isWithin) within++;
    else over++;
    const note = key === 'strength' && !isWithin ? ' (small count: a single session is a large percentage)' : '';
    return `${name} ${pct.padStart(7)}%  ${isWithin ? 'within 1%' : 'OVER 1%'}${note}`;
  });
  const skipped = KEYS.length - within - over;
  return [...lines, `Total: ${within} of ${KEYS.length} within 1%, ${over} over 1%, ${skipped} not compared`];
}
