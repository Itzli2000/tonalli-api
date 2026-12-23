import type { ReplayResult } from './raw-replay.service';

export interface ReplayOptions {
  dryRun: boolean;
}

const USAGE = 'Usage: raw:replay --all [--dry-run]';

/**
 * Throws, with what to do, unless the arguments are exactly known: a `--dry-run` that is misspelled
 * or lost must not become a run that saves. npm keeps the options written before `--`, and all that
 * is left of them is a variable such as `npm_config_dry_run`.
 */
export function readReplayOptions(args: string[], env: NodeJS.ProcessEnv): ReplayOptions {
  if (Object.keys(env).some((name) => /^npm_config_dry/i.test(name))) {
    throw new Error(`npm kept the dry run option for itself, so nothing was run. Write the options after the last --\n${USAGE}`);
  }
  const flags = args.filter((arg) => arg !== '--');
  if (!flags.includes('--all') || flags.some((flag) => flag !== '--all' && flag !== '--dry-run')) throw new Error(USAGE);
  return { dryRun: flags.includes('--dry-run') };
}

/** The first line, printed before anything is read. */
export const describeMode = ({ dryRun }: ReplayOptions): string => (dryRun ? 'Dry run: nothing will be saved' : 'This run saves');

/** Whether a raw row failed that did not fail when it arrived, as far as the raw row says. */
export const hasNewFailures = ({ failures }: ReplayResult): boolean => failures.some(({ failedBefore }) => !failedBefore);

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
