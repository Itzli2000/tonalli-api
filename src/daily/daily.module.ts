import { Module } from '@nestjs/common';
import { DailyRefreshService } from './daily-refresh.service';
import { DailyRepository } from './daily.repository';

/** The daily table (tech spec 8.6): derived data, rebuilt from the clean tables. */
@Module({
  providers: [DailyRepository, DailyRefreshService],
  exports: [DailyRepository, DailyRefreshService],
})
export class DailyModule {}
