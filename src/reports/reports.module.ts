import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { ActivityController } from './activity.controller';
import { ActivityService } from './activity.service';
import { BodyController } from './body.controller';
import { BodyService } from './body.service';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';
import { TrainingController } from './training.controller';
import { TrainingService } from './training.service';

/** The routes that serve one screen each, read from daily_summary and the workout tables. */
@Module({
  imports: [SettingsModule],
  controllers: [HomeController, ActivityController, BodyController, TrainingController],
  providers: [HomeService, ActivityService, BodyService, TrainingService],
})
export class ReportsModule {}
