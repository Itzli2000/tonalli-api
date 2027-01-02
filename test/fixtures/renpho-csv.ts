// Made-up scale exports: the Spanish headers of design 5.2 plus invented columns that must be ignored.
export const HEADER = {
  date: 'Fecha',
  time: 'Hora',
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
  invented: 'Columna inventada',
} as const;

export type Column = keyof typeof HEADER;

export const DEFAULT_COLUMNS: Column[] = [
  'date', 'time', 'weight_kg', 'body_fat_pct', 'visceral_fat', 'body_water_pct', 'muscle_mass_kg',
  'bone_mass_kg', 'protein_pct', 'bmr_kcal', 'metabolic_age', 'lean_mass_kg', 'invented',
];

const FILLER: Partial<Record<Column, string>> = { invented: 'xyz' };

/** A row of made-up values; `overrides` replaces any column. */
export function renphoRow(overrides: Partial<Record<Column, string>> = {}): Partial<Record<Column, string>> {
  return {
    date: '2026.03.10', time: '07:30:00', visceral_fat: '8', body_water_pct: '55.5', muscle_mass_kg: '50.2',
    bone_mass_kg: '2.9', protein_pct: '17.3', bmr_kcal: '1600', metabolic_age: '30',
    weight_kg: '70.5', body_fat_pct: '20.1', lean_mass_kg: '56.3', ...FILLER, ...overrides,
  };
}

export interface RenphoCsvOptions {
  /** The columns to write, in order. */
  columns?: Column[];
  /** Replaces a header text (to test missing headers). */
  headers?: Partial<Record<Column, string>>;
  /** Columns left out of the file. */
  omit?: Column[];
  lineEnd?: '\n' | '\r\n';
  bom?: boolean;
  /** Adds a blank last line. */
  trailingBlank?: boolean;
}

export function renphoCsv(rows: Partial<Record<Column, string>>[], options: RenphoCsvOptions = {}): string {
  const { headers = {}, omit = [], lineEnd = '\n', bom = false, trailingBlank = false } = options;
  const columns = (options.columns ?? DEFAULT_COLUMNS).filter((c) => !omit.includes(c));
  const head = columns.map((c) => headers[c] ?? HEADER[c]).join(',');
  const lines = [head, ...rows.map((row) => columns.map((c) => row[c] ?? FILLER[c] ?? '--').join(','))];
  return `${bom ? '\uFEFF' : ''}${lines.join(lineEnd)}${lineEnd}${trailingBlank ? lineEnd : ''}`;
}
