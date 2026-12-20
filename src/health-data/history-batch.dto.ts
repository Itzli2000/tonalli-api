import { ApiProperty } from '@nestjs/swagger';

// The contract of POST /ingest/health-history, for OpenAPI. Validation is mapHistoryBatch's job,
// so a bad batch takes the same path as a bad Health Auto Export body (raw kept, 422).
class HistoryDailyValueDto {
  @ApiProperty({ example: '2025-09-03' }) day!: string;
  @ApiProperty({ enum: ['steps', 'active_kcal', 'basal_kcal', 'exercise_min', 'resting_hr', 'hrv_sdnn', 'vo2max'] })
  metric!: string;
  @ApiProperty() value!: number;
}
class HistoryBodyMeasurementDto {
  @ApiProperty({ enum: ['weight_kg', 'body_fat_pct', 'lean_mass_kg'] }) metric!: string;
  @ApiProperty({ format: 'date-time' }) measuredAt!: string;
  @ApiProperty() value!: number;
  @ApiProperty() sourceName!: string;
}
class HistorySleepNightDto {
  @ApiProperty({ example: '2025-09-04' }) wakeDay!: string;
  @ApiProperty({ format: 'date-time' }) sleepStart!: string;
  @ApiProperty({ format: 'date-time' }) sleepEnd!: string;
  @ApiProperty() asleepMin!: number;
  @ApiProperty({ type: Number, nullable: true }) coreMin!: number | null;
  @ApiProperty({ type: Number, nullable: true }) deepMin!: number | null;
  @ApiProperty({ type: Number, nullable: true }) remMin!: number | null;
  @ApiProperty({ type: Number, nullable: true }) awakeMin!: number | null;
}
class HistoryWorkoutDto {
  @ApiProperty({ example: 'xml:3f2a…' }) externalId!: string;
  @ApiProperty({ example: 'strength' }) activityType!: string;
  @ApiProperty() sourceName!: string;
  @ApiProperty({ format: 'date-time' }) startedAt!: string;
  @ApiProperty({ format: 'date-time' }) endedAt!: string;
  @ApiProperty({ type: Number, nullable: true }) activeKcal!: number | null;
  @ApiProperty({ type: Number, nullable: true }) avgHr!: number | null;
  @ApiProperty({ type: Number, nullable: true }) maxHr!: number | null;
}

/** One month of Apple Health history, summarized by day on the Mac (ADR-0005). */
export class HistoryBatchDto {
  @ApiProperty({ example: '2025-09', description: 'Every day in the batch must fall in this month.' }) month!: string;
  @ApiProperty({ type: [HistoryDailyValueDto] }) dailyValues!: HistoryDailyValueDto[];
  @ApiProperty({ type: [HistoryBodyMeasurementDto] }) bodyMeasurements!: HistoryBodyMeasurementDto[];
  @ApiProperty({ type: [HistorySleepNightDto] }) sleepNights!: HistorySleepNightDto[];
  @ApiProperty({ type: [HistoryWorkoutDto] }) workouts!: HistoryWorkoutDto[];
}
