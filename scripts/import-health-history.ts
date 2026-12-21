import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';
import type { HistoryBatchDto } from '../src/health-data/history-batch.dto';
import { readExport } from './health-history/read-export';
import { sendBatches } from './health-history/send';
import { HistorySummarizer } from './health-history/summarize';

// pnpm history:import <path/to/exportar.xml> --weigh-ins-from 2025-08-29 --from 2025-09-03 --until 2026-12-17 --dry-run
// pnpm history:import <path/to/exportar.xml> --weigh-ins-from 2025-08-29 --from 2025-09-03 --until 2026-12-17 --api http://localhost:3000
// --from is the watch's first day; weigh-ins come from the scale, so --weigh-ins-from (optional, default
// --from, never later) lets them start earlier.
// Summarizes the Apple Health XML export by month (M5 plan, Task 6) and, with --api, sends each month
// to POST /ingest/health-history (Task 7). The token comes only from TONALLI_INGEST_TOKEN.
// The numbers it prints are health data: they stay in this terminal, never in the repo or a PR.
// Steps: docs/runbooks/health-history-import.md.
const USAGE =
  'usage: pnpm history:import <exportar.xml> [--weigh-ins-from YYYY-MM-DD] --from YYYY-MM-DD --until YYYY-MM-DD (--dry-run | --api <url>)';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function describeMonth(batch: HistoryBatchDto): string {
  const steps = batch.dailyValues.filter((v) => v.metric === 'steps');
  const active = batch.dailyValues.filter((v) => v.metric === 'active_kcal');
  const totalSteps = steps.reduce((sum, v) => sum + v.value, 0);
  const avgActive = active.length ? active.reduce((sum, v) => sum + v.value, 0) / active.length : 0;
  const byType = new Map<string, number>();
  for (const w of batch.workouts) byType.set(w.activityType, (byType.get(w.activityType) ?? 0) + 1);
  const workouts = [...byType].map(([type, n]) => `${type} ${n}`).join(', ') || 'none';
  return [
    batch.month,
    `days with steps ${steps.length}`,
    `steps ${Math.round(totalSteps)}`,
    `avg active kcal ${Math.round(avgActive)}`,
    `weigh-ins ${batch.bodyMeasurements.filter((m) => m.metric === 'weight_kg').length}`,
    `nights ${batch.sleepNights.length}`,
    `workouts ${workouts}`,
  ].join(' | ');
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      from: { type: 'string' },
      until: { type: 'string' },
      'weigh-ins-from': { type: 'string' },
      'dry-run': { type: 'boolean' },
      api: { type: 'string' },
    },
  });
  const [path] = positionals;
  const { from, until } = values;
  if (!path || !from || !until || !DAY.test(from) || !DAY.test(until) || from > until) throw new Error(USAGE);
  const weighInsFrom = values['weigh-ins-from'] ?? from;
  if (!DAY.test(weighInsFrom) || weighInsFrom > from) throw new Error(USAGE);
  const dryRun = values['dry-run'] === true;
  if (dryRun === Boolean(values.api)) throw new Error(USAGE);
  const token = process.env.TONALLI_INGEST_TOKEN ?? '';
  if (!dryRun && !token) throw new Error('set TONALLI_INGEST_TOKEN first (read -rs TONALLI_INGEST_TOKEN; export it)');

  const started = Date.now();
  const summarizer = new HistorySummarizer({ from, until, weighInsFrom });
  await readExport(createReadStream(path), summarizer);
  const batches = summarizer.batches();

  if (!dryRun && values.api) {
    const sent = await sendBatches(batches, { api: values.api, token, fetch, log: (line) => console.log(line) });
    console.log(`${sent.sent} months sent to ${values.api}: ${sent.stored} stored, ${sent.duplicate} duplicate`);
    return;
  }

  for (const batch of batches) console.log(describeMonth(batch));
  console.log(`${batches.length} months, ${summarizer.skippedDays()} days outside ${from}..${until} skipped`);
  for (const [what, n] of summarizer.ignored()) console.log(`ignored: ${what} (${n} records)`);
  console.log(`read in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
