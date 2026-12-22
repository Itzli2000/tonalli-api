import { Module } from '@nestjs/common';
import { DailyModule } from '../daily/daily.module';
import { WorkoutsModule } from '../workouts/workouts.module';
import { RenphoIngestService } from './renpho-ingest.service';
import { RenphoController } from './renpho.controller';
import { RenphoRepository } from './renpho.repository';

/** The scale's CSV (M8). */
@Module({
  imports: [WorkoutsModule, DailyModule],
  controllers: [RenphoController],
  providers: [RenphoRepository, RenphoIngestService],
})
export class RenphoModule {}
