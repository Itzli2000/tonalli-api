import { Module } from '@nestjs/common';
import { HealthDataModule } from '../health-data/health-data.module';
import { IngestController } from './ingest.controller';
import { IngestTokenGuard } from './ingest-token.guard';

@Module({
  imports: [HealthDataModule],
  controllers: [IngestController],
  providers: [IngestTokenGuard],
})
export class IngestModule {}
