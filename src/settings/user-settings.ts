import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/api-error';

export const THEMES = ['system', 'light', 'dark'] as const;

export interface UserSettings {
  sleepGoalMin: number;
  stepsGoal: number;
  weightLimitKg: number | null;
  /** Weeks in a row above the limit before Inicio warns. */
  alertWeeks: number;
  theme: (typeof THEMES)[number];
}

const isIntegerIn = (value: unknown, min: number, max: number): boolean =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** One check per field, stricter than the table's CHECKs, so a bad value is a 422 and never a database error. */
const RULES: Record<keyof UserSettings, { valid: (value: unknown) => boolean; expected: string }> = {
  sleepGoalMin: { valid: (v) => isIntegerIn(v, 1, 1440), expected: 'an integer from 1 to 1440' },
  stepsGoal: { valid: (v) => isIntegerIn(v, 1, 200_000), expected: 'an integer from 1 to 200000' },
  weightLimitKg: {
    valid: (v) => v === null || (typeof v === 'number' && v >= 1 && v <= 999),
    expected: 'null or a number from 1 to 999',
  },
  alertWeeks: { valid: (v) => isIntegerIn(v, 2, 8), expected: 'an integer from 2 to 8' },
  theme: { valid: (v) => THEMES.some((theme) => theme === v), expected: `one of ${THEMES.join(', ')}` },
};

const invalid = (message: string) => new ApiError('INVALID_PAYLOAD', HttpStatus.UNPROCESSABLE_ENTITY, message);

/** Checks the body of PUT /settings. Any field may be missing; an unknown one is an error, so a typo is not ignored. */
export function parseSettingsPatch(body: unknown): Partial<UserSettings> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalid('The body must be an object');
  for (const [field, value] of Object.entries(body)) {
    if (!Object.hasOwn(RULES, field)) throw invalid('The body has an unknown field');
    const rule = RULES[field as keyof UserSettings];
    if (!rule.valid(value)) throw invalid(`${field} must be ${rule.expected}`);
  }
  return body;
}
