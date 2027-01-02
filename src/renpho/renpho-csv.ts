import { fromMexicoCityLocal } from '../common/local-day';

// Design 5.2: columns are found by header name, never by position. These 7 are the ones `scaleLatest` answers.
export const RENPHO_METRICS = [
  'visceral_fat', 'body_water_pct', 'muscle_mass_kg', 'bone_mass_kg', 'protein_pct', 'bmr_kcal', 'metabolic_age',
] as const;
export type RenphoMetric = (typeof RENPHO_METRICS)[number];

/** Health has these too, but often a day later (rule 9). Their headers are optional. */
export const RENPHO_BODY_METRICS = ['weight_kg', 'body_fat_pct', 'lean_mass_kg'] as const;
export type StoredMetric = RenphoMetric | (typeof RENPHO_BODY_METRICS)[number];
const STORED_METRICS: StoredMetric[] = [...RENPHO_METRICS, ...RENPHO_BODY_METRICS];

export const RENPHO_HEADERS: Record<StoredMetric, string> = {
  visceral_fat: 'Grasa visceral',
  body_water_pct: 'Porcentaje de agua corporal(%)',
  muscle_mass_kg: 'Masa muscular(kg)',
  bone_mass_kg: 'Masa ósea(kg)',
  protein_pct: 'Porcentaje de proteína(%)',
  bmr_kcal: 'Tasa Metabólica Basal(kcal)',
  metabolic_age: 'Edad metabólica',
  weight_kg: 'Peso(kg)',
  body_fat_pct: 'Porcentaje de grasa corporal(%)',
  lean_mass_kg: 'Peso corporal sin grasa(kg)',
};

const DATE_HEADER = 'Fecha';
const TIME_HEADER = 'Hora';

/** Design 5.3 and the M8 plan (task 2); both ends are valid. A value outside is read as missing. */
export const SANE_RANGES: Record<StoredMetric, { min: number; max: number }> = {
  visceral_fat: { min: 1, max: 59 },
  body_water_pct: { min: 20, max: 80 },
  muscle_mass_kg: { min: 10, max: 150 },
  bone_mass_kg: { min: 0.5, max: 10 },
  protein_pct: { min: 5, max: 40 },
  bmr_kcal: { min: 500, max: 5000 },
  metabolic_age: { min: 10, max: 100 },
  weight_kg: { min: 20, max: 300 },
  body_fat_pct: { min: 2, max: 75 },
  lean_mass_kg: { min: 10, max: 200 },
};

/** Design 5.3: a weigh-in outside is from a scale with the wrong clock, and one of 1970 would start the whole history there. */
const FIRST_INSTANT = fromMexicoCityLocal('2015-01-01', '00:00:00').getTime();
const MAX_AHEAD_MS = 24 * 60 * 60 * 1000;

export interface RenphoWeighIn {
  measuredAt: Date;
  values: Partial<Record<StoredMetric, number>>;
}

export interface ParsedRenphoCsv {
  rowsRead: number;
  rowsSkipped: number;
  repeatedRows: number;
  weighIns: RenphoWeighIn[];
}

export class InvalidRenphoCsvError extends Error {
  constructor(message: string, readonly missingHeaders: string[]) {
    super(message);
    this.name = 'InvalidRenphoCsvError';
  }
}

/** Splits text into records of fields. Handles quotes (commas, doubled quotes, line breaks inside), LF and CRLF (the CR and the LF each end a record; the empty one between them is dropped as blank). */
function readRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (char === '"' && field.trim() === '') quoted = true; // elsewhere a quote is plain text
    else if (char === ',') { record.push(field); field = ''; }
    else if (char === '\n' || char === '\r') {
      record.push(field); records.push(record);
      record = []; field = '';
    } else field += char;
  }
  record.push(field);
  records.push(record);
  return records.filter((r) => r.some((f) => f.trim() !== ''));
}

function readNumber(raw: string | undefined): number | null {
  const text = (raw ?? '').trim();
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}

/** Null when the date or the time cannot be read, or is outside the bounds of design 5.3. */
function readInstant(rawDay: string | undefined, rawTime: string | undefined, now: Date): Date | null {
  const day = /^(\d{4})\.(\d{2})\.(\d{2})$/.exec((rawDay ?? '').trim());
  const time = /^(\d{2}):(\d{2}):(\d{2})$/.exec((rawTime ?? '').trim());
  if (!day || !time) return null;
  // A day or month that does not exist rolls over into another month, so the month no longer matches.
  const month = Number(day[2]);
  if (new Date(Date.UTC(Number(day[1]), month - 1, Number(day[3]))).getUTCMonth() !== month - 1) return null;
  if (Number(time[1]) > 23 || Number(time[2]) > 59 || Number(time[3]) > 59) return null;
  const instant = fromMexicoCityLocal(`${day[1]}-${day[2]}-${day[3]}`, time[0]);
  if (instant.getTime() < FIRST_INSTANT || instant.getTime() > now.getTime() + MAX_AHEAD_MS) return null;
  return instant;
}

export function parseRenphoCsv(text: string, now: Date): ParsedRenphoCsv {
  const [header = [], ...rows] = readRecords(text);
  // `trim` also removes a leading BOM (U+FEFF) from the first header.
  const names = header.map((name) => name.trim());
  const indexOf = (name: string) => names.indexOf(name);

  const required = [DATE_HEADER, TIME_HEADER, ...RENPHO_METRICS.map((m) => RENPHO_HEADERS[m])];
  const missing = required.filter((name) => indexOf(name) === -1);
  if (missing.length > 0) {
    throw new InvalidRenphoCsvError(`Missing headers: ${missing.join(', ')}`, missing);
  }
  const dateIndex = indexOf(DATE_HEADER);
  const timeIndex = indexOf(TIME_HEADER);

  const byInstant = new Map<number, RenphoWeighIn>();
  let rowsSkipped = 0;
  let repeatedRows = 0;
  for (const row of rows) {
    const measuredAt = readInstant(row[dateIndex], row[timeIndex], now);
    const values: Partial<Record<StoredMetric, number>> = {};
    for (const metric of STORED_METRICS) {
      const value = readNumber(row[indexOf(RENPHO_HEADERS[metric])]);
      const { min, max } = SANE_RANGES[metric];
      if (value !== null && value >= min && value <= max) values[metric] = value;
    }
    if (!measuredAt || Object.keys(values).length === 0) { rowsSkipped++; continue; }

    const existing = byInstant.get(measuredAt.getTime());
    if (!existing) { byInstant.set(measuredAt.getTime(), { measuredAt, values }); continue; }
    repeatedRows++;
    for (const metric of STORED_METRICS) {
      if (values[metric] !== undefined) existing.values[metric] ??= values[metric];
    }
  }
  return { rowsRead: rows.length, rowsSkipped, repeatedRows, weighIns: [...byInstant.values()] };
}

/** Raw to clean for the scale: the upload and `raw:replay` both read a file with this. */
export function readRenphoFile(text: string, now: Date): ParsedRenphoCsv {
  const csv = parseRenphoCsv(text, now);
  // A file that brings nothing is not an upload: it must not count as data received.
  if (!csv.weighIns.length) throw new InvalidRenphoCsvError('No usable weigh-in', []);
  return csv;
}
