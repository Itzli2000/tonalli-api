import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';

/** The routes that serve one screen each, read from daily_summary. */
@Module({
  imports: [SettingsModule],
  controllers: [HomeController],
  providers: [HomeService],
})
export class ReportsModule {}
