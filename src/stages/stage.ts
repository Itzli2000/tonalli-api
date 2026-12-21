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

function asObject(body: unknown): object {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw invalid('The body must be an object');
  return body;
}

/** Checks the body of PATCH /stages/:id. Any field may be missing; an unknown one is an error. */
export function parseStagePatch(body: unknown): Partial<StageInput> {
  const patch: Partial<StageInput> = { ...asObject(body) };
  for (const [field, value] of Object.entries(patch)) {
    if (!Object.hasOwn(RULES, field)) throw invalid('The body has an unknown field');
    const rule = RULES[field as keyof StageInput];
    if (!rule.valid(value)) throw invalid(`${field} must be ${rule.expected}`);
  }
  if (patch.name) patch.name = patch.name.trim();
  if (patch.note?.trim() === '') patch.note = null;
  return patch;
}

/** The end is checked against the start of the whole stage, so a patch needs the saved one first. */
export function checkDates({ startsOn, endsOn }: StageInput): void {
  if (endsOn !== null && endsOn < startsOn) throw invalid('endsOn must not be before startsOn');
}

/** Checks the body of POST /stages. endsOn and note may be missing, which is the same as null. */
export function parseNewStage(body: unknown): StageInput & { closeStageId?: string } {
  const { closeStageId, ...fields }: { closeStageId?: unknown } = asObject(body);
  if (closeStageId !== undefined && typeof closeStageId !== 'string') throw invalid('closeStageId must be a text');
  // An undefined required field does not pass its rule.
  const required = { name: undefined, kind: undefined, startsOn: undefined };
  const stage = parseStagePatch({ ...required, endsOn: null, note: null, ...fields }) as StageInput;
  checkDates(stage);
  return closeStageId === undefined ? stage : { ...stage, closeStageId };
}
