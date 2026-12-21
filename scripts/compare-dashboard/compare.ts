/** One value per period (a day, a week's Monday or a month); null is "no data". */
export type Values = Map<string, number | null>;

export interface Comparison {
  equal: number;
  differ: number;
  /** The dashboard has a value and Tonalli does not. */
  missingOurs: number;
  /** Tonalli has a value and the dashboard does not. */
  missingTheirs: number;
  /** The 5 largest differences, as a percentage of the dashboard's value. */
  worst: { day: string; diffPct: number }[];
}

/**
 * `decimals` is how many the dashboard kept. Two values are equal when rounding alone explains the
 * gap (half of the last decimal), whichever way each side rounds a 5.
 */
export function compareDays(ours: Values, theirs: Values, decimals = 0): Comparison {
  const tolerance = 0.5 / 10 ** decimals + 1e-9; // 1e-9: 7.55 - 7.5 is not exactly 0.05 in floating point
  const result: Comparison = { equal: 0, differ: 0, missingOurs: 0, missingTheirs: 0, worst: [] };
  for (const day of new Set([...ours.keys(), ...theirs.keys()])) {
    const our = ours.get(day) ?? null;
    const their = theirs.get(day) ?? null;
    if (our === null && their === null) continue;
    if (our === null) result.missingOurs++;
    else if (their === null) result.missingTheirs++;
    else if (Math.abs(our - their) <= tolerance) result.equal++;
    else {
      result.differ++;
      result.worst.push({ day, diffPct: diffPct(our, their) });
    }
  }
  result.worst = result.worst.sort((a, b) => b.diffPct - a.diffPct).slice(0, 5);
  return result;
}

/** The gap as a percentage of the dashboard's value. Against a 0, any other number is 100%. */
export function diffPct(our: number, their: number): number {
  if (our === their) return 0;
  return their === 0 ? 100 : (Math.abs(our - their) / Math.abs(their)) * 100;
}

/** One column of a simple CSV (no quoted cells), by its key column. An empty cell is null. */
export function readColumn(csv: string, key: string, column: string): Values {
  const [header, ...rows] = csv.trim().split(/\r?\n/).map((line) => line.split(','));
  const indexOf = (name: string): number => {
    const index = header.indexOf(name);
    if (index < 0) throw new Error(`column not found: ${name}`);
    return index;
  };
  const keyIndex = indexOf(key);
  const valueIndex = indexOf(column);
  return new Map(rows.map((row) => [row[keyIndex], row[valueIndex] ? Number(row[valueIndex]) : null]));
}
