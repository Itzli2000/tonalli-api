import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { Client } from 'pg';
import { compareDays, readColumn, Values } from './compare-dashboard/compare';

// pnpm dashboard:compare --from 2025-09-04 --until 2026-12-13 --csv-dir <folder outside the repo>
// Compares daily_summary (DATABASE_URL, the local database) with the CSVs of the manual dashboard.
// It prints counts, dates and percentages, never a value. Steps: docs/runbooks/compare-dashboard.md.
const USAGE = 'usage: pnpm dashboard:compare --from YYYY-MM-DD --until YYYY-MM-DD --csv-dir <folder>';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// `decimals` is how many the CSV keeps. Weeks start on Monday in both.
const FILES = [
  {
    file: 'gasto_diario.csv',
    key: 'fecha',
    period: 'day::text',
    columns: {
      pasos: { value: 'avg(steps)', decimals: 0 },
      activas_kcal: { value: 'avg(active_kcal)', decimals: 0 },
      basal_kcal: { value: 'avg(basal_kcal)', decimals: 0 },
      tdee: { value: 'avg(total_kcal)', decimals: 0 },
      ejercicio_min: { value: 'avg(exercise_min)', decimals: 0 },
      sueno_h: { value: 'avg(sleep_min) / 60', decimals: 1 },
    },
  },
  {
    file: 'peso_semanal.csv',
    key: 'semana',
    period: "date_trunc('week', day)::date::text",
    columns: { peso_kg: { value: 'avg(weight_kg)', decimals: 2 }, grasa_pct: { value: 'avg(body_fat_pct)', decimals: 1 } },
  },
  {
    file: 'marcadores_mensual.csv',
    key: 'mes',
    period: "to_char(day, 'YYYY-MM')",
    columns: {
      fc_reposo: { value: 'avg(resting_hr)', decimals: 1 },
      hrv_ms: { value: 'avg(hrv_sdnn)', decimals: 1 },
      vo2max: { value: 'avg(vo2max)', decimals: 1 },
      sueno_h: { value: 'avg(sleep_min) / 60', decimals: 1 },
    },
  },
];

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { from: { type: 'string' }, until: { type: 'string' }, 'csv-dir': { type: 'string' } },
  });
  const { from, until, 'csv-dir': dir } = values;
  if (!from || !until || !dir || !DAY.test(from) || !DAY.test(until) || from > until) throw new Error(USAGE);

  if (existsSync('.env')) process.loadEnvFile('.env');
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const users = await db.query('SELECT DISTINCT user_id FROM daily_summary');
    if (users.rowCount !== 1) throw new Error(`expected daily_summary of 1 user, found ${users.rowCount}`);
    for (const { file, key, period, columns } of FILES) {
      const csv = readFileSync(join(dir, file), 'utf8');
      console.log(`\n${file}`);
      for (const [column, { value, decimals }] of Object.entries(columns)) {
        const { rows } = await db.query<{ period: string; value: string | null }>(
          `SELECT ${period} AS period, ${value} AS value
             FROM daily_summary WHERE day BETWEEN $1 AND $2 GROUP BY 1`,
          [from, until],
        );
        const ours: Values = new Map(rows.map((r) => [r.period, r.value === null ? null : Number(r.value)]));
        const { equal, differ, missingOurs, missingTheirs, worst } = compareDays(
          ours,
          readColumn(csv, key, column),
          decimals,
        );
        console.log(
          `  ${column.padEnd(14)} equal ${equal} | differ ${differ} | only dashboard ${missingOurs} | only tonalli ${missingTheirs}`,
        );
        if (worst.length) console.log(`    ${worst.map((w) => `${w.day} ${w.diffPct.toFixed(1)}%`).join(', ')}`);
      }
    }
  } finally {
    await db.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
