import { Module } from '@nestjs/common';
import { DataDeletionService } from './data-deletion.service';
import { DataSummaryService } from './data-summary.service';
import { DataController } from './data.controller';

/** The user's health data as a whole: its summary by source and its full deletion (M8). */
@Module({
  controllers: [DataController],
  providers: [DataDeletionService, DataSummaryService],
})
export class DataModule {}
