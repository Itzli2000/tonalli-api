import { DEFAULT_COLUMNS, HEADER, renphoCsv, renphoRow, type Column } from '../../test/fixtures/renpho-csv';
import { InvalidRenphoCsvError, parseRenphoCsv as parseRenphoCsvAt, RENPHO_BODY_METRICS, RENPHO_HEADERS, RENPHO_METRICS, SANE_RANGES, type StoredMetric } from './renpho-csv';

const SCALE_VALUES = {
  visceral_fat: 8, body_water_pct: 55.5, muscle_mass_kg: 50.2, bone_mass_kg: 2.9,
  protein_pct: 17.3, bmr_kcal: 1600, metabolic_age: 30,
};
const ROW_VALUES = { ...SCALE_VALUES, weight_kg: 70.5, body_fat_pct: 20.1, lean_mass_kg: 56.3 };
const ALL_METRICS: StoredMetric[] = [...RENPHO_METRICS, ...RENPHO_BODY_METRICS];

// 09:00 on 2026-12-22 in Mexico City.
const NOW = new Date('2026-12-22T15:00:00Z');
const parseRenphoCsv = (text: string) => parseRenphoCsvAt(text, NOW);

describe('parseRenphoCsv', () => {
  it('maps every header of design 5.2 to its metric and ignores invented columns', () => {
    const result = parseRenphoCsv(renphoCsv([renphoRow()]));
    expect(RENPHO_METRICS).toEqual(['visceral_fat', 'body_water_pct', 'muscle_mass_kg', 'bone_mass_kg', 'protein_pct', 'bmr_kcal', 'metabolic_age']);
    expect(RENPHO_BODY_METRICS).toEqual(['weight_kg', 'body_fat_pct', 'lean_mass_kg']);
    for (const metric of ALL_METRICS) expect(RENPHO_HEADERS[metric]).toBe(HEADER[metric]);
    expect(result).toEqual({
      rowsRead: 1, rowsSkipped: 0, repeatedRows: 0,
      weighIns: [{ measuredAt: new Date('2026-03-10T13:30:00Z'), values: ROW_VALUES }],
    });
  });

  it('reads the same with the columns in another order', () => {
    const reversed = [...DEFAULT_COLUMNS].reverse();
    const rows = [renphoRow(), renphoRow({ time: '08:00:00', muscle_mass_kg: '51' })];
    expect(parseRenphoCsv(renphoCsv(rows, { columns: reversed }))).toEqual(parseRenphoCsv(renphoCsv(rows)));
  });

  it('reads the same with a BOM, CRLF line ends and a blank last line', () => {
    const rows = [renphoRow(), renphoRow({ time: '08:00:00' })];
    const plain = parseRenphoCsv(renphoCsv(rows));
    expect(plain.rowsRead).toBe(2);
    expect(parseRenphoCsv(renphoCsv(rows, { bom: true, lineEnd: '\r\n', trailingBlank: true }))).toEqual(plain);
    expect(parseRenphoCsv(renphoCsv(rows, { bom: true }))).toEqual(plain);
    expect(parseRenphoCsv(renphoCsv(rows, { lineEnd: '\r\n' }))).toEqual(plain);
    expect(parseRenphoCsv(renphoCsv(rows, { trailingBlank: true }))).toEqual(plain);
  });

  it('does not count a blank line in the middle as a row', () => {
    const [head, ...rest] = renphoCsv([renphoRow(), renphoRow({ time: '08:00:00' })]).trimEnd().split('\n');
    const result = parseRenphoCsv([head, rest[0], '', '   ', rest[1]].join('\n'));
    expect(result.rowsRead).toBe(2);
  });

  it('reads quoted fields, with commas, doubled quotes and a quoted number', () => {
    const csv = [
      `"Fecha","Hora","${HEADER.invented}","${HEADER.visceral_fat}","${HEADER.body_water_pct}","${HEADER.muscle_mass_kg}","${HEADER.bone_mass_kg}","${HEADER.protein_pct}","${HEADER.bmr_kcal}","${HEADER.metabolic_age}"`,
      '"2026.03.10","07:30:00","a, ""b""","8","55.5","50.2","2.9","17.3","1600","30"',
    ].join('\n');
    expect(parseRenphoCsv(csv).weighIns[0].values).toEqual(SCALE_VALUES);
  });

  it('reads a quoted field that spans a line break without splitting the row', () => {
    const csv = [
      `Fecha,Hora,${HEADER.invented},${RENPHO_METRICS.map((m) => RENPHO_HEADERS[m]).join(',')}`,
      '2026.03.10,07:30:00,"line one\nline two",8,55.5,50.2,2.9,17.3,1600,30',
    ].join('\n');
    const result = parseRenphoCsv(csv);
    expect(result.rowsRead).toBe(1);
    expect(result.weighIns[0].values).toEqual(SCALE_VALUES);
  });

  it('keeps reading rows after a quote in the middle of an unquoted field', () => {
    const rows = [renphoRow({ invented: 'a 5" b' }), renphoRow({ time: '08:00:00' }), renphoRow({ time: '09:00:00' })];
    const result = parseRenphoCsv(renphoCsv(rows));
    expect(result).toMatchObject({ rowsRead: 3, rowsSkipped: 0 });
    expect(result.weighIns.map((w) => w.values)).toEqual([ROW_VALUES, ROW_VALUES, ROW_VALUES]);
  });

  it('keeps the other metrics when one is "--", empty or not a number', () => {
    for (const bad of ['--', '', 'abc']) {
      const { weighIns } = parseRenphoCsv(renphoCsv([renphoRow({ bone_mass_kg: bad })]));
      const others: Record<string, number> = { ...ROW_VALUES };
      delete others.bone_mass_kg;
      expect(weighIns).toHaveLength(1);
      expect(weighIns[0].values).toEqual(others);
    }
  });

  it('treats a short row (fewer fields than the header) as missing values', () => {
    const csv = `${renphoCsv([]).trimEnd()}\n2026.03.10,07:30:00,70,20,8\n`;
    const { weighIns } = parseRenphoCsv(csv);
    expect(weighIns[0].values).toEqual({ weight_kg: 70, body_fat_pct: 20, visceral_fat: 8 });
  });

  it('skips a row too short to have a time, or a date', () => {
    const noTime = `${renphoCsv([]).trimEnd()}\n2026.03.10\n`;
    expect(parseRenphoCsv(noTime)).toMatchObject({ rowsRead: 1, rowsSkipped: 1, weighIns: [] });
    const noDate = `${renphoCsv([], { columns: ['time', 'date', ...RENPHO_METRICS] }).trimEnd()}\n07:30:00\n`;
    expect(parseRenphoCsv(noDate)).toMatchObject({ rowsRead: 1, rowsSkipped: 1, weighIns: [] });
  });

  describe.each(ALL_METRICS.map((m) => [m, SANE_RANGES[m]] as [StoredMetric, { min: number; max: number }]))(
    'range of %s',
    (metric, { min, max }) => {
      const only = (value: number) => parseRenphoCsv(renphoCsv([renphoRow({ [metric]: String(value) } as Partial<Record<Column, string>>)])).weighIns[0].values[metric];

      it('keeps both ends', () => {
        expect(only(min)).toBe(min);
        expect(only(max)).toBe(max);
      });

      it('drops a value just outside each end', () => {
        expect(only(min - 0.01)).toBeUndefined();
        expect(only(max + 0.01)).toBeUndefined();
      });
    },
  );

  it('has the ranges of the plan', () => {
    expect(SANE_RANGES).toEqual({
      visceral_fat: { min: 1, max: 59 }, body_water_pct: { min: 20, max: 80 }, muscle_mass_kg: { min: 10, max: 150 },
      bone_mass_kg: { min: 0.5, max: 10 }, protein_pct: { min: 5, max: 40 }, bmr_kcal: { min: 500, max: 5000 },
      metabolic_age: { min: 10, max: 100 }, weight_kg: { min: 20, max: 300 }, body_fat_pct: { min: 2, max: 75 },
      lean_mass_kg: { min: 10, max: 200 },
    });
  });

  it('skips and counts rows with a bad date, a bad time or no time', () => {
    const rows = [
      renphoRow({ date: '2026.02.30' }),
      renphoRow({ time: '25:00:00' }),
      renphoRow({ time: '' }),
      renphoRow({ date: '2026-03-10' }),
      renphoRow({ time: '07:60:00' }),
      renphoRow({ time: '07:30:00' }),
    ];
    const result = parseRenphoCsv(renphoCsv(rows));
    expect(result.rowsRead).toBe(6);
    expect(result.rowsSkipped).toBe(5);
    expect(result.weighIns).toHaveLength(1);
  });

  it.each([
    ['the first second of 2015', { date: '2015.01.01', time: '00:00:00' }, '2015-01-01T06:00:00.000Z'],
    ['exactly one day ahead of now', { date: '2026.12.23', time: '09:00:00' }, '2026-12-23T15:00:00.000Z'],
  ])('keeps a row at %s', (_, row, instant) => {
    const result = parseRenphoCsv(renphoCsv([renphoRow(row)]));
    expect(result).toMatchObject({ rowsRead: 1, rowsSkipped: 0 });
    expect(result.weighIns.map((w) => w.measuredAt.toISOString())).toEqual([instant]);
  });

  it.each([
    // 2015-01-01 in UTC, but still 2014 in Mexico City.
    ['the last second of 2014', { date: '2014.12.31', time: '23:59:59' }],
    ['1970, from a scale that lost its clock', { date: '1970.01.01' }],
    ['one day and one second ahead of now', { date: '2026.12.23', time: '09:00:01' }],
  ])('skips and counts a row at %s, and keeps the others', (_, row) => {
    const result = parseRenphoCsv(renphoCsv([renphoRow(row), renphoRow()]));
    expect(result).toMatchObject({ rowsRead: 2, rowsSkipped: 1, repeatedRows: 0 });
    expect(result.weighIns.map((w) => w.measuredAt.toISOString())).toEqual(['2026-03-10T13:30:00.000Z']);
  });

  it('skips a row where none of the values is usable, and counts it', () => {
    const allGone = Object.fromEntries(ALL_METRICS.map((m) => [m, '--'])) as Partial<Record<Column, string>>;
    const result = parseRenphoCsv(renphoCsv([renphoRow(allGone), renphoRow({ time: '08:00:00' })]));
    expect(result).toMatchObject({ rowsRead: 2, rowsSkipped: 1, repeatedRows: 0 });
    expect(result.weighIns).toHaveLength(1);
  });

  it('keeps a row with only a weight as a weigh-in', () => {
    const onlyWeight = { ...Object.fromEntries(ALL_METRICS.map((m) => [m, '--'])), weight_kg: '71' };
    const result = parseRenphoCsv(renphoCsv([renphoRow(onlyWeight)]));
    expect(result).toMatchObject({ rowsRead: 1, rowsSkipped: 0 });
    expect(result.weighIns.map((w) => w.values)).toEqual([{ weight_kg: 71 }]);
  });

  it('reads a file without weight, body fat and lean mass as before', () => {
    const result = parseRenphoCsv(renphoCsv([renphoRow()], { omit: ['weight_kg', 'body_fat_pct', 'lean_mass_kg'] }));
    expect(result).toEqual({
      rowsRead: 1, rowsSkipped: 0, repeatedRows: 0,
      weighIns: [{ measuredAt: new Date('2026-03-10T13:30:00Z'), values: SCALE_VALUES }],
    });
  });

  it('merges rows with the same instant: the first usable value of each metric wins', () => {
    const first = renphoRow({ muscle_mass_kg: '--', bone_mass_kg: '3.1', weight_kg: '--' });
    const second = renphoRow({ muscle_mass_kg: '49', bone_mass_kg: '3.3' });
    const result = parseRenphoCsv(renphoCsv([first, second]));
    expect(result).toMatchObject({ rowsRead: 2, rowsSkipped: 0, repeatedRows: 1 });
    expect(result.weighIns).toHaveLength(1);
    expect(result.weighIns[0].values).toMatchObject({ muscle_mass_kg: 49, bone_mass_kg: 3.1, weight_kg: 70.5 });
  });

  it('does not add a key for a metric that no row of the same instant has', () => {
    const row = renphoRow({ muscle_mass_kg: '--' });
    const { weighIns } = parseRenphoCsv(renphoCsv([row, row]));
    expect(Object.keys(weighIns[0].values)).toEqual(ALL_METRICS.filter((m) => m !== 'muscle_mass_kg'));
  });

  it('counts every extra row of the same instant, and adds up: read = skipped + repeated + weigh-ins', () => {
    const rows = [renphoRow(), renphoRow(), renphoRow(), renphoRow({ time: '09:00:00' }), renphoRow({ date: 'bad' })];
    const result = parseRenphoCsv(renphoCsv(rows));
    expect(result.repeatedRows).toBe(2);
    expect(result.rowsRead).toBe(result.rowsSkipped + result.repeatedRows + result.weighIns.length);
  });

  it('puts a 23:30 local weigh-in on its own local day (next UTC day) and 00:00 on the next', () => {
    const result = parseRenphoCsv(renphoCsv([renphoRow({ time: '23:30:00' }), renphoRow({ date: '2026.03.11', time: '00:00:00' })]));
    expect(result.weighIns.map((w) => w.measuredAt.toISOString())).toEqual(['2026-03-11T05:30:00.000Z', '2026-03-11T06:00:00.000Z']);
  });

  it('returns no weigh-ins for a file with only the header', () => {
    expect(parseRenphoCsv(renphoCsv([]))).toEqual({ rowsRead: 0, rowsSkipped: 0, repeatedRows: 0, weighIns: [] });
  });

  it('names every missing header in the error', () => {
    const csv = renphoCsv([renphoRow()], { omit: ['time', 'bone_mass_kg'] });
    let error: unknown;
    try { parseRenphoCsv(csv); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(InvalidRenphoCsvError);
    expect((error as InvalidRenphoCsvError).missingHeaders).toEqual(['Hora', 'Masa ósea(kg)']);
  });

  it('reports a missing Fecha, and a renamed header (another language) as missing', () => {
    expect(() => parseRenphoCsv(renphoCsv([renphoRow()], { omit: ['date'] }))).toThrow(InvalidRenphoCsvError);
    const english = renphoCsv([renphoRow()], { headers: { muscle_mass_kg: 'Muscle mass(kg)' } });
    expect(() => parseRenphoCsv(english)).toThrow(expect.objectContaining({ missingHeaders: ['Masa muscular(kg)'] }));
  });

  it('reports every header as missing for an empty file', () => {
    expect(() => parseRenphoCsv('')).toThrow(expect.objectContaining({ missingHeaders: ['Fecha', 'Hora', ...RENPHO_METRICS.map((m) => RENPHO_HEADERS[m])] }));
  });
});
