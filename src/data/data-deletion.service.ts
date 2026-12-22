import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { lockDailyRebuild } from '../daily/daily.repository';
import { HEVY_SYNC_LOCK_KEY, syncInProgress } from '../hevy/hevy-sync.lock';

/**
 * Where the user's health data lives (M8 design 7); exercises and sets go with their workouts.
 * raw_payloads is last: the tables before it point to it, so none has to be updated on the way.
 */
const HEALTH_DATA_TABLES = [
  'body_measurements',
  'daily_metric_values',
  'sleep_nights',
  'renpho_measurements',
  'workouts',
  'daily_summary',
  'source_status',
  'raw_payloads',
] as const;

/** Full deletion (tech spec 8.7). The account, settings, stages and Hevy connection stay. */
@Injectable()
export class DataDeletionService {
  private readonly logger = new Logger(DataDeletionService.name);

  constructor(private readonly db: DataSource) {}

  async deleteAll(userId: string): Promise<void> {
    const deleted = await this.db.transaction(async (tx) => {
      // A running sync would save its cursor afterwards, and the history would not come back.
      // No waiting: a backfill can take minutes.
      const [{ locked }] = await tx.query(`SELECT pg_try_advisory_xact_lock(${HEVY_SYNC_LOCK_KEY}) AS locked`, [userId]);
      if (!locked) throw syncInProgress();
      // A rebuild running at the same time would write the old days back.
      await lockDailyRebuild(tx, userId);
      const counts: string[] = [];
      for (const table of HEALTH_DATA_TABLES) {
        const [, rows]: [unknown, number] = await tx.query(`DELETE FROM ${table} WHERE user_id = $1`, [userId]);
        counts.push(`${table} ${rows}`);
      }
      return counts;
    });
    this.logger.log(`health data deleted: ${deleted.join(', ')}`);
  }
}
