import { Module } from '@nestjs/common';
import { HevyModule } from '../hevy/hevy.module';
import { SettingsController } from './settings.controller';
import { UserSettingsRepository } from './user-settings.repository';

@Module({
  imports: [HevyModule],
  controllers: [SettingsController],
  providers: [UserSettingsRepository],
  exports: [UserSettingsRepository],
})
export class SettingsModule {}
