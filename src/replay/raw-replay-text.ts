import type { ReplayResult } from './raw-replay.service';

export interface ReplayOptions {
  dryRun: boolean;
}

/** Null without `--all`, or with anything unknown: a misspelled `--dry-run` must not write. */
export function readReplayOptions(args: string[]): ReplayOptions | null {
  const flags = args.filter((arg) => arg !== '--');
  if (!flags.includes('--all') || flags.some((flag) => flag !== '--all' && flag !== '--dry-run')) return null;
  return { dryRun: flags.includes('--dry-run') };
}

/** What the command prints for one user: counts, ids of raw rows and names of errors. Never a value. */
export function describeReplay({ groups, failures, days }: ReplayResult, { dryRun }: ReplayOptions): string[] {
  return [
    ...groups.map(({ source, kind, read, failed, written }) => {
      const counts = Object.entries(written).map(([name, count]) => `${count} ${name}`);
      return `${source} ${kind}: ${read} raw rows, ${failed} failed; ${counts.join(', ') || 'nothing written'}`;
    }),
    ...failures.map(
      ({ rawId, source, kind, reason, failedBefore }) =>
        `FAILED raw ${rawId} (${source} ${kind}): ${reason}${failedBefore ? ', as when it arrived' : ''}`,
    ),
    `${days} days rebuilt`,
    dryRun ? 'Dry run: nothing was saved' : 'Saved',
  ];
}
