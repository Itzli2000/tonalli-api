import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { ApiError } from '../common/api-error';
import { HevySyncService } from './hevy-sync.service';

/**
 * Every hour at minute 23: Hevy asks schedulers to avoid the top of the hour. Off in tests,
 * so it never fires in the middle of one and takes the lock.
 */
@Injectable()
export class HevySyncCron {
  private readonly logger = new Logger(HevySyncCron.name);

  constructor(
    private readonly db: DataSource,
    private readonly sync: HevySyncService,
  ) {}

  @Cron('23 * * * *', { name: 'hevy-sync', disabled: process.env.NODE_ENV === 'test' })
  async runAll(): Promise<void> {
    const users: { user_id: string }[] = await this.db.query('SELECT user_id FROM hevy_connections');
    for (const { user_id: userId } of users) {
      try {
        const result = await this.sync.run(userId);
        // Counts only: never workout content, never the key.
        this.logger.log(
          `Hevy sync ${result.mode}: ${result.workoutsUpserted} upserted, ${result.workoutsDeleted} deleted, ${result.pages} pages`,
        );
      } catch (error) {
        if (error instanceof ApiError) this.logger.warn(`Hevy sync failed: ${error.code}`);
        else this.logger.error('Hevy sync failed', error instanceof Error ? error.stack : String(error));
      }
    }
  }
}
