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
