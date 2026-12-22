import { Module } from '@nestjs/common';
import { DataDeletionService } from './data-deletion.service';
import { DataController } from './data.controller';

/** Full deletion of the health data (M8). */
@Module({
  controllers: [DataController],
  providers: [DataDeletionService],
})
export class DataModule {}
