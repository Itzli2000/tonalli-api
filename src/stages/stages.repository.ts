import { HttpStatus, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import { ApiError } from '../common/api-error';
import type { DayRange } from '../rules/period';
import { checkDates, type Stage, type StageInput } from './stage';

// text because pg returns date columns as Date objects.
const STAGE_COLUMNS = `id, name, kind, starts_on::text AS "startsOn", ends_on::text AS "endsOn", note`;

@Injectable()
export class StagesRepository {
  constructor(private readonly db: DataSource) {}

  /** The stages of the user, newest first. */
  list(userId: string): Promise<Stage[]> {
    return this.db.query<Stage[]>(`SELECT ${STAGE_COLUMNS} FROM stages WHERE user_id = $1 ORDER BY starts_on DESC`, [userId]);
  }

  /** The stages that share at least one day with the range, oldest first. */
  touching(userId: string, { from, to }: DayRange): Promise<Stage[]> {
    return this.db.query<Stage[]>(
      `SELECT ${STAGE_COLUMNS} FROM stages
        WHERE user_id = $1 AND daterange(starts_on, ends_on, '[]') && daterange($2, $3, '[]')
        ORDER BY starts_on`,
      [userId, from, to],
    );
  }

  /** null for an unknown id, a malformed one and one of another user: the three look the same from outside. */
  async find(userId: string, id: string, db: EntityManager = this.db.manager): Promise<Stage | null> {
    if (!isUUID(id)) return null;
    const [stage] = await db.query<Stage[]>(`SELECT ${STAGE_COLUMNS} FROM stages WHERE user_id = $1 AND id = $2`, [userId, id]);
    return stage ?? null;
  }

  /**
   * Throws STAGE_OVERLAP with the earliest stage that shares a day with the new one. With closeStageId,
   * that stage ends the day before in the same transaction, so it stays open if the new one is not saved.
   */
  create(userId: string, input: StageInput, closeStageId?: string): Promise<Stage> {
    return this.write(userId, async (tx) => {
      if (closeStageId !== undefined) {
        if (!(await this.find(userId, closeStageId, tx))) throw stageNotFound();
        // Nothing to close if it already has an end or did not start before: the overlap decides.
        await tx.query(
          `UPDATE stages SET ends_on = $3::date - 1, updated_at = now()
            WHERE user_id = $1 AND id = $2 AND ends_on IS NULL AND starts_on < $3::date`,
          [userId, closeStageId, input.startsOn],
        );
      }
      return this.saveWithoutOverlap(tx, userId, input, null, async () => {
        const [stage] = await tx.query<Stage[]>(
          `INSERT INTO stages (user_id, name, kind, starts_on, ends_on, note)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${STAGE_COLUMNS}`,
          [userId, input.name, input.kind, input.startsOn, input.endsOn, input.note],
        );
        return stage;
      });
    });
  }

  /** Changes only the fields of the patch. The dates and the overlap are checked on the result. */
  update(userId: string, id: string, patch: Partial<StageInput>): Promise<Stage> {
    return this.write(userId, async (tx) => {
      const current = await this.find(userId, id, tx);
      if (!current) throw stageNotFound();
      const result = { ...current, ...patch };
      checkDates(result);
      return this.saveWithoutOverlap(tx, userId, result, id, async () => {
        await tx.query(
          `UPDATE stages SET name = $3, kind = $4, starts_on = $5, ends_on = $6, note = $7, updated_at = now()
            WHERE user_id = $1 AND id = $2`,
          [userId, id, result.name, result.kind, result.startsOn, result.endsOn, result.note],
        );
        return result;
      });
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    if (!isUUID(id)) throw stageNotFound();
    await this.write(userId, async (tx) => {
      const [, deleted] = await tx.query<[unknown[], number]>('DELETE FROM stages WHERE user_id = $1 AND id = $2', [userId, id]);
      if (deleted === 0) throw stageNotFound();
    });
  }

  private async saveWithoutOverlap(
    tx: EntityManager,
    userId: string,
    stage: StageInput,
    editedId: string | null,
    save: () => Promise<Stage>,
  ): Promise<Stage> {
    const overlapped = await earliestOverlap(tx, userId, stage, editedId);
    if (overlapped) throw stageOverlap(overlapped);
    try {
      return await save();
    } catch (error) {
      // The lock leaves nothing for the constraint to find, unless something else writes in the table.
      if (!isExclusionViolation(error)) throw error;
      // Outside tx: after an error, Postgres takes no more queries in it.
      throw stageOverlap(await earliestOverlap(this.db.manager, userId, stage, editedId));
    }
  }

  /** One write per user at a time. The lock is released when the transaction ends. */
  private write<T>(userId: string, work: (tx: EntityManager) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext('stages:' || $1))`, [userId]);
      return work(tx);
    });
  }
}

/** Leaves out the stage being edited, which always overlaps itself. */
async function earliestOverlap(
  db: EntityManager,
  userId: string,
  { startsOn, endsOn }: StageInput,
  editedId: string | null,
): Promise<Stage | undefined> {
  const [stage] = await db.query<Stage[]>(
    `SELECT ${STAGE_COLUMNS} FROM stages
      WHERE user_id = $1 AND daterange(starts_on, ends_on, '[]') && daterange($2, $3, '[]')
        AND id IS DISTINCT FROM $4
      ORDER BY starts_on LIMIT 1`,
    [userId, startsOn, endsOn, editedId],
  );
  return stage;
}

const isExclusionViolation = (error: unknown): boolean =>
  error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23P01';

/** The name goes only in `stage`, never in the message. */
function stageOverlap(stage?: Stage): ApiError {
  const overlapped = stage && { id: stage.id, name: stage.name, startsOn: stage.startsOn, endsOn: stage.endsOn };
  return new ApiError('STAGE_OVERLAP', HttpStatus.CONFLICT, 'The stage overlaps another one', overlapped);
}

function stageNotFound(): ApiError {
  return new ApiError('NOT_FOUND', HttpStatus.NOT_FOUND, 'No such stage');
}
