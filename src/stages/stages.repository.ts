import { HttpStatus, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import { ApiError } from '../common/api-error';
import type { Stage } from './stage';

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

function stageNotFound(): ApiError {
  return new ApiError('NOT_FOUND', HttpStatus.NOT_FOUND, 'No such stage');
}
