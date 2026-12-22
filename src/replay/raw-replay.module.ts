import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from '../config/env.validation';
import { DatabaseModule } from '../database/database.module';
import { RawReplayService } from './raw-replay.service';

/**
 * The root module of the `raw:replay` command. Not AppModule: that one brings the Hevy client and the
 * scheduler, and a command running at minute 23 would start a sync.
 */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }), DatabaseModule],
  providers: [RawReplayService],
})
export class RawReplayModule {}
