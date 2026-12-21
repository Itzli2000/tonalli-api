import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DailyModule } from '../daily/daily.module';
import { WorkoutsModule } from '../workouts/workouts.module';
import { HevyClient } from './hevy.client';
import { HevyConnection } from './hevy-connection.entity';
import { HevyConnectionsService } from './hevy-connections.service';
import { HevySyncController } from './hevy-sync.controller';
import { HevySyncCron } from './hevy-sync.cron';
import { HevySyncService } from './hevy-sync.service';

@Module({
  imports: [TypeOrmModule.forFeature([HevyConnection]), WorkoutsModule, DailyModule],
  controllers: [HevySyncController],
  providers: [
    // A factory, so Nest does not try to inject the constructor's fetch and sleep functions.
    { provide: HevyClient, useFactory: () => new HevyClient() },
    HevyConnectionsService,
    HevySyncService,
    HevySyncCron,
  ],
  exports: [HevyClient, HevyConnectionsService],
})
export class HevyModule {}
