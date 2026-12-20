import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';
import type { HistoryBatchDto } from '../src/health-data/history-batch.dto';
import { readExport } from './health-history/read-export';
import { HistorySummarizer } from './health-history/summarize';

// pnpm history:import <path/to/exportar.xml> --from 2025-09-03 --until 2026-12-17 --dry-run
// Summarizes the Apple Health XML export by month (M5 plan, Task 6). Sending to the API is Task 7.
// The numbers it prints are health data: they stay in this terminal, never in the repo or a PR.
const USAGE = 'usage: pnpm history:import <exportar.xml> --from YYYY-MM-DD --until YYYY-MM-DD --dry-run';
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
    options: { from: { type: 'string' }, until: { type: 'string' }, 'dry-run': { type: 'boolean' } },
  });
  const [path] = positionals;
  const { from, until } = values;
  if (!path || !from || !until || !DAY.test(from) || !DAY.test(until) || from > until) throw new Error(USAGE);
  if (!values['dry-run']) throw new Error('only --dry-run exists for now; sending to the API comes in Task 7');

  const started = Date.now();
  const summarizer = new HistorySummarizer({ from, until });
  await readExport(createReadStream(path), summarizer);
  const batches = summarizer.batches();

  for (const batch of batches) console.log(describeMonth(batch));
  console.log(`${batches.length} months, ${summarizer.skippedDays()} days outside ${from}..${until} skipped`);
  for (const [what, n] of summarizer.ignoredByUnit()) console.log(`ignored for its unit: ${what} (${n} records)`);
  console.log(`read in ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
