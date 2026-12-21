import { HttpStatus, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { DataSource, QueryFailedError, type EntityManager } from 'typeorm';
import { ApiError } from '../common/api-error';
import type { Stage, StageInput } from './stage';

// text because pg returns date columns as Date objects.
const STAGE_COLUMNS = `id, name, kind, starts_on::text AS "startsOn", ends_on::text AS "endsOn", note`;

@Injectable()
export class StagesRepository {
  constructor(private readonly db: DataSource) {}

  /** The stages of the user, newest first. */
  list(userId: string): Promise<Stage[]> {
    return this.db.query<Stage[]>(`SELECT ${STAGE_COLUMNS} FROM stages WHERE user_id = $1 ORDER BY starts_on DESC`, [userId]);
  }

  /** null for an unknown id, a malformed one and one of another user: the three look the same from outside. */
  async find(userId: string, id: string): Promise<Stage | null> {
    if (!isUUID(id)) return null;
    const [stage] = await this.db.query<Stage[]>(`SELECT ${STAGE_COLUMNS} FROM stages WHERE user_id = $1 AND id = $2`, [userId, id]);
    return stage ?? null;
  }

  /** Throws STAGE_OVERLAP with the earliest stage that shares a day with the new one. */
  async create(userId: string, input: StageInput): Promise<Stage> {
    try {
      return await this.write(userId, async (tx) => {
        const overlapped = await earliestOverlap(tx, userId, input);
        if (overlapped) throw stageOverlap(overlapped);
        const [stage] = await tx.query<Stage[]>(
          `INSERT INTO stages (user_id, name, kind, starts_on, ends_on, note)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${STAGE_COLUMNS}`,
          [userId, input.name, input.kind, input.startsOn, input.endsOn, input.note],
        );
        return stage;
      });
    } catch (error) {
      // The lock leaves nothing for the constraint to find, unless something else writes in the table.
      if (!isExclusionViolation(error)) throw error;
      throw stageOverlap(await earliestOverlap(this.db.manager, userId, input));
    }
  }

  async remove(userId: string, id: string): Promise<void> {
    if (!isUUID(id)) throw stageNotFound();
    await this.write(userId, async (tx) => {
      const [, deleted] = await tx.query<[unknown[], number]>('DELETE FROM stages WHERE user_id = $1 AND id = $2', [userId, id]);
      if (deleted === 0) throw stageNotFound();
    });
  }

  /** One write per user at a time. The lock is released when the transaction ends. */
  private write<T>(userId: string, work: (tx: EntityManager) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext('stages:' || $1))`, [userId]);
      return work(tx);
    });
  }
}

async function earliestOverlap(db: EntityManager, userId: string, { startsOn, endsOn }: StageInput): Promise<Stage | undefined> {
  const [stage] = await db.query<Stage[]>(
    `SELECT ${STAGE_COLUMNS} FROM stages
      WHERE user_id = $1 AND daterange(starts_on, ends_on, '[]') && daterange($2, $3, '[]')
      ORDER BY starts_on LIMIT 1`,
    [userId, startsOn, endsOn],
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
