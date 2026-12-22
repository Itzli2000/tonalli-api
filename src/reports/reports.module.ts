import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { SourcesModule } from '../sources/sources.module';
import { StagesModule } from '../stages/stages.module';
import { ActivityController } from './activity.controller';
import { ActivityService } from './activity.service';
import { BodyController } from './body.controller';
import { BodyService } from './body.service';
import { ExerciseController } from './exercise.controller';
import { ExerciseService } from './exercise.service';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';
import { ReportController } from './report.controller';
import { ReportService } from './report.service';
import { TrainingController } from './training.controller';
import { TrainingService } from './training.service';
import { WorkoutsController } from './workouts.controller';
import { WorkoutsService } from './workouts.service';

/** The routes that serve one screen each, read from daily_summary and the workout tables. */
@Module({
  imports: [SettingsModule, SourcesModule, StagesModule],
  controllers: [HomeController, ActivityController, BodyController, TrainingController, WorkoutsController, ExerciseController, ReportController],
  providers: [HomeService, ActivityService, BodyService, TrainingService, WorkoutsService, ExerciseService, ReportService],
})
export class ReportsModule {}
