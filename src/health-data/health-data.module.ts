import { Module } from '@nestjs/common';
import { DailyModule } from '../daily/daily.module';
import { WorkoutsModule } from '../workouts/workouts.module';
import { HealthIngestService } from './health-ingest.service';
import { HealthRepository } from './health.repository';

/** Apple Health data (M5). Named health-data so it is not confused with the /health status route. */
@Module({
  imports: [WorkoutsModule, DailyModule],
  providers: [HealthRepository, HealthIngestService],
  exports: [HealthRepository, HealthIngestService],
})
export class HealthDataModule {}
