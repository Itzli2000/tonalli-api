import { Module } from '@nestjs/common';
import { HevyClient } from './hevy.client';

@Module({
  // A factory, so Nest does not try to inject the constructor's fetch and sleep functions.
  providers: [{ provide: HevyClient, useFactory: () => new HevyClient() }],
  exports: [HevyClient],
})
export class HevyModule {}
