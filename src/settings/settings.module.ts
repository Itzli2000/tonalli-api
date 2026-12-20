import { Module } from '@nestjs/common';
import { HevyModule } from '../hevy/hevy.module';
import { SettingsController } from './settings.controller';

@Module({
  imports: [HevyModule],
  controllers: [SettingsController],
})
export class SettingsModule {}
