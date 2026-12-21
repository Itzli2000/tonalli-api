import { Injectable, Logger } from '@nestjs/common';
import { DailyRepository } from './daily.repository';

/**
 * Keeps the daily table up to date after an ingestion or a sync. It rebuilds the whole history
 * instead of the days that arrived: it takes milliseconds, and nobody has to work out which days
 * changed (a workout moved to another date changes two, a merge can change others).
 */
@Injectable()
export class DailyRefreshService {
  private readonly logger = new Logger(DailyRefreshService.name);

  constructor(private readonly daily: DailyRepository) {}

  /**
   * With `changed` false it only rebuilds when yesterday is missing: a day is left out while it is
   * the current one, and nothing may arrive afterwards to add it.
   *
   * Never throws: the data is already stored, and the next refresh or `daily:rebuild` recovers.
   */
  async refresh(userId: string, { changed }: { changed: boolean }): Promise<void> {
    try {
      if (!changed && (await this.daily.reachesYesterday(userId))) return;
      const days = await this.daily.rebuildAll(userId);
      this.logger.log(`daily table: ${days} days rebuilt`);
    } catch (error) {
      this.logger.error('daily table: rebuild failed', error instanceof Error ? error.stack : String(error));
    }
  }
}
