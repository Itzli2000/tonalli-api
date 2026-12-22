import { describeMode, hasNewFailures, readReplayOptions } from './raw-replay-text';

const read = (args: string[], env: NodeJS.ProcessEnv = {}) => () => readReplayOptions(args, env);

describe('readReplayOptions', () => {
  it('needs --all', () => {
    expect(read([])).toThrow('Usage: raw:replay --all [--dry-run]');
    expect(read(['--dry-run'])).toThrow('Usage');
    expect(read(['--all'])()).toEqual({ dryRun: false });
  });

  it('takes --dry-run, in any order and after a -- that the package manager passes on', () => {
    expect(read(['--dry-run', '--all'])()).toEqual({ dryRun: true });
    expect(read(['--', '--all', '--dry-run'])()).toEqual({ dryRun: true });
  });

  it('refuses anything else: a misspelled --dry-run must not write', () => {
    expect(read(['--all', '--dryrun'])).toThrow('Usage');
    expect(read(['--all', 'dry-run'])).toThrow('Usage');
  });

  // `npm run raw:replay:prod --dry-run -- --all`: npm keeps the option, and only this variable tells.
  it.each(['npm_config_dry_run', 'npm_config_dryrun', 'npm_config_dry', 'NPM_CONFIG_DRY_RUN'])(
    'refuses when npm kept the option for itself (%s), and says why',
    (name) => {
      expect(read(['--all'], { [name]: 'true' })).toThrow(/npm kept .*after the last --[^]*Usage/);
      expect(read(['--all', '--dry-run'], { [name]: 'true' })).toThrow('npm kept');
    },
  );

  it('does not mind the other variables of npm', () => {
    expect(read(['--all'], { npm_config_user_agent: 'npm', npm_lifecycle_script: 'x --dry-run' })()).toEqual({ dryRun: false });
  });
});

it('says before starting whether the run saves', () => {
  expect(describeMode({ dryRun: true })).toBe('Dry run: nothing will be saved');
  expect(describeMode({ dryRun: false })).toBe('This run saves');
});

describe('hasNewFailures', () => {
  const failure = { rawId: 'r', source: 'hevy', kind: 'event', reason: 'TypeError' } as const;
  const result = (...before: boolean[]) => ({ groups: [], days: 0, failures: before.map((failedBefore) => ({ ...failure, failedBefore })) });

  it('is true only for a raw row that did not fail when it arrived', () => {
    expect(hasNewFailures(result())).toBe(false);
    expect(hasNewFailures(result(true, true))).toBe(false);
    expect(hasNewFailures(result(true, false))).toBe(true);
  });
});
