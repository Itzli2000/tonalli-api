import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { type SourceName, type SourceRow, sourceState } from './source-state';
import type { SourceDto } from './sources.dto';

/** The order they are answered in. */
const SOURCES: SourceName[] = ['health', 'hevy', 'renpho'];

@Injectable()
export class SourcesService {
  constructor(private readonly db: DataSource) {}

  /** The user's rows of source_status, by source name; a source never received has none. */
  rows(userId: string): Promise<SourceRow[]> {
    return this.db.query<SourceRow[]>(
      `SELECT source, last_data_at AS "lastDataAt", last_run_at AS "lastRunAt",
              last_error AS "lastError", last_error_at AS "lastErrorAt"
         FROM source_status WHERE user_id = $1 ORDER BY source`,
      [userId],
    );
  }

  /** The time of the user's latest weigh-in of the scale, whatever its hour; null without any. */
  async lastMeasuredAt(userId: string): Promise<Date | null> {
    const [row]: { at: Date | null }[] = await this.db.query(
      'SELECT max(measured_at) AS at FROM renpho_measurements WHERE user_id = $1',
      [userId],
    );
    return row.at;
  }

  /** The start of the user's latest Hevy workout that is not deleted; null without any. */
  async lastWorkoutAt(userId: string): Promise<Date | null> {
    const [row]: { at: Date | null }[] = await this.db.query(
      `SELECT max(started_at) AS at FROM workouts WHERE user_id = $1 AND origin = 'hevy' AND deleted_at IS NULL`,
      [userId],
    );
    return row.at;
  }

  async sources(userId: string, now = new Date()): Promise<SourceDto[]> {
    const [rows, lastMeasuredAt, lastWorkoutAt] = await Promise.all([
      this.rows(userId),
      this.lastMeasuredAt(userId),
      this.lastWorkoutAt(userId),
    ]);
    return SOURCES.map((source) => {
      const row = rows.find((r) => r.source === source) ?? null;
      return {
        source,
        lastDataAt: row?.lastDataAt ?? null,
        lastRunAt: row?.lastRunAt ?? null,
        lastErrorAt: row?.lastErrorAt ?? null,
        state: sourceState(row, now),
        ...(source === 'hevy' && { lastWorkoutAt }),
        ...(source === 'renpho' && { lastMeasuredAt }),
      };
    });
  }
}
