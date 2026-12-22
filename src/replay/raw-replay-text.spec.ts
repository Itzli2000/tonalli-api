import { readReplayOptions } from './raw-replay-text';

describe('readReplayOptions', () => {
  it('needs --all', () => {
    expect(readReplayOptions([])).toBeNull();
    expect(readReplayOptions(['--dry-run'])).toBeNull();
    expect(readReplayOptions(['--all'])).toEqual({ dryRun: false });
  });

  it('takes --dry-run, in any order and after a -- that the package manager passes on', () => {
    expect(readReplayOptions(['--dry-run', '--all'])).toEqual({ dryRun: true });
    expect(readReplayOptions(['--', '--all', '--dry-run'])).toEqual({ dryRun: true });
  });

  it('refuses anything else: a misspelled --dry-run must not write', () => {
    expect(readReplayOptions(['--all', '--dryrun'])).toBeNull();
    expect(readReplayOptions(['--all', 'dry-run'])).toBeNull();
  });
});
