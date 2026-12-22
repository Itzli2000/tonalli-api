import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/api-error';

/** SQL of the advisory lock key of a user's Hevy sync; `$1` is the user id. */
export const HEVY_SYNC_LOCK_KEY = `hashtext('hevy-sync:' || $1)`;

/** For whoever finds that lock taken. */
export function syncInProgress(): ApiError {
  return new ApiError('SYNC_IN_PROGRESS', HttpStatus.CONFLICT, 'A Hevy sync is already running');
}
