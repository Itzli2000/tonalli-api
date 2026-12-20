import { InvalidHealthPayloadError } from './hae-date';

/** Small shape checks for bodies we did not design. Each throws InvalidHealthPayloadError. */
export type Json = Record<string, unknown>;

export const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A list of objects; a missing key is an empty list. */
export function list(value: unknown, what: string): Json[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(isObject)) throw new InvalidHealthPayloadError(`${what} is not a list of objects`);
  return value;
}

export function number(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new InvalidHealthPayloadError(`${what} is not a number`);
  return value;
}
