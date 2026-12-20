import { Module } from '@nestjs/common';
import { HealthRepository } from './health.repository';

/** Apple Health data (M5). Named health-data so it is not confused with the /health status route. */
@Module({
  providers: [HealthRepository],
  exports: [HealthRepository],
})
export class HealthDataModule {}
