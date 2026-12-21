import { Module } from '@nestjs/common';
import { DailyRepository } from './daily.repository';

/** The daily table (tech spec 8.6): derived data, rebuilt from the clean tables. */
@Module({
  providers: [DailyRepository],
  exports: [DailyRepository],
})
export class DailyModule {}
