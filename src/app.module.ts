import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from './auth/auth.module';
import { ApiExceptionFilter } from './common/api-exception.filter';
import { CryptoModule } from './crypto/crypto.module';
import { defaultJsonParser, ingestJsonParser } from './common/body-parser.middleware';
import { validateEnv } from './config/env.validation';
import { DailyModule } from './daily/daily.module';
import { DataModule } from './data/data.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { IngestModule } from './ingest/ingest.module';
import { RenphoModule } from './renpho/renpho.module';
import { ReportsModule } from './reports/reports.module';
import { SettingsModule } from './settings/settings.module';
import { SourcesModule } from './sources/sources.module';
import { StagesModule } from './stages/stages.module';
import { UsersModule } from './users/users.module';
import { WorkoutsModule } from './workouts/workouts.module';
import { HealthDataModule } from './health-data/health-data.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ScheduleModule.forRoot(),
    CryptoModule,
    DatabaseModule,
    HealthModule,
    UsersModule,
    AuthModule,
    IngestModule,
    SettingsModule,
    WorkoutsModule,
    HealthDataModule,
    DailyModule,
    ReportsModule,
    StagesModule,
    RenphoModule,
    SourcesModule,
    DataModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // First match wins: a body parsed by the 5 MB parser is skipped by the 100 KB one.
    consumer
      .apply(ingestJsonParser)
      .forRoutes({ path: 'ingest/*path', method: RequestMethod.ALL })
      .apply(defaultJsonParser)
      .forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}
