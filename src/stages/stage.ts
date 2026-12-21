import { HttpStatus } from '@nestjs/common';
import { ApiError } from '../common/api-error';

export const STAGE_KINDS = ['deficit', 'transition', 'maintenance', 'other'] as const;

/** What the user writes of a stage. Both days belong to it; a null end means it is still open. */
export interface StageInput {
  name: string;
  kind: (typeof STAGE_KINDS)[number];
  startsOn: string;
  endsOn: string | null;
  note: string | null;
}

export interface Stage extends StageInput {
  id: string;
}

/** Counts characters, not UTF-16 units. Postgres cannot save the character 0 in a text. */
const isTextUpTo = (value: unknown, max: number): value is string =>
  typeof value === 'string' && [...value].length <= max && !value.includes('\u0000');

/** A real date as YYYY-MM-DD, from the year 2000 on. new Date() turns February 30 into March 2, so it is compared back. */
function isDay(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '2000-01-01') return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** One check per field, as strict as the table or more, so a bad value is a 422 and never a database error. */
const RULES: Record<keyof StageInput, { valid: (value: unknown) => boolean; expected: string }> = {
  name: {
    valid: (v) => typeof v === 'string' && v.trim() !== '' && isTextUpTo(v.trim(), 60),
    expected: 'a text of 1 to 60 characters',
  },
  kind: { valid: (v) => STAGE_KINDS.some((kind) => kind === v), expected: `one of ${STAGE_KINDS.join(', ')}` },
  startsOn: { valid: isDay, expected: 'a date from 2000-01-01 on' },
  endsOn: { valid: (v) => v === null || isDay(v), expected: 'null or a date from 2000-01-01 on' },
  note: { valid: (v) => v === null || isTextUpTo(v, 500), expected: 'null or a text of up to 500 characters' },
};

const invalid = (message: string) => new ApiError('INVALID_PAYLOAD', HttpStatus.UNPROCESSABLE_ENTITY, message);

/** Checks the body of POST /stages. endsOn and note may be missing, which is the same as null; an unknown field is an error. */
export function parseNewStage(body: unknown): StageInput {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalid('The body must be an object');
  if (Object.keys(body).some((field) => !Object.hasOwn(RULES, field))) throw invalid('The body has an unknown field');
  const stage = { endsOn: null, note: null, ...body } as StageInput;
  for (const [field, rule] of Object.entries(RULES)) {
    if (!rule.valid(stage[field as keyof StageInput])) throw invalid(`${field} must be ${rule.expected}`);
  }
  if (stage.endsOn !== null && stage.endsOn < stage.startsOn) throw invalid('endsOn must not be before startsOn');
  return { ...stage, name: stage.name.trim(), note: stage.note?.trim() ? stage.note : null };
}
