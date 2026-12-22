import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/api-error';

/** What the screen asks the user to type (M8, D9). */
export const CONFIRMATION_TEXT = 'BORRAR TODO';

/** Passes only for a body that is exactly `{ "confirm": "BORRAR TODO" }`. */
export function parseConfirmation(body: unknown): void {
  const exact =
    typeof body === 'object' &&
    body !== null &&
    !Array.isArray(body) &&
    Object.keys(body).length === 1 &&
    (body as { confirm?: unknown }).confirm === CONFIRMATION_TEXT;
  if (!exact) {
    throw new ApiError('CONFIRMATION_REQUIRED', HttpStatus.BAD_REQUEST, `Send { "confirm": "${CONFIRMATION_TEXT}" }`);
  }
}
