import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HevyClient } from './hevy.client';
import { HevyConnection } from './hevy-connection.entity';
import { HevyConnectionsService } from './hevy-connections.service';

@Module({
  imports: [TypeOrmModule.forFeature([HevyConnection])],
  providers: [
    // A factory, so Nest does not try to inject the constructor's fetch and sleep functions.
    { provide: HevyClient, useFactory: () => new HevyClient() },
    HevyConnectionsService,
  ],
  exports: [HevyClient, HevyConnectionsService],
})
export class HevyModule {}
