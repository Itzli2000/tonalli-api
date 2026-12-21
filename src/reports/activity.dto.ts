import { ApiProperty } from '@nestjs/swagger';
import { SeriesDto } from './series.dto';

export class FitnessMonthDto {
  @ApiProperty({ example: '2026-01', description: 'YYYY-MM.' })
  month!: string;

  @ApiProperty({ type: Number, nullable: true })
  vo2max!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Beats per minute.' })
  restingHr!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Milliseconds.' })
  hrvSdnn!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  sleepMin!: number | null;
}

export class ActivityDayDto {
  @ApiProperty({ format: 'date' })
  day!: string;

  @ApiProperty({ type: Number, nullable: true })
  activeKcal!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  basalKcal!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Active plus basal, as both are shown.' })
  totalKcal!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  steps!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  exerciseMin!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  sleepMin!: number | null;
}

const AVERAGE = 'Average of the 7 days that end on each day; null with fewer than 4 with data. Has no named gaps.';

export class ActivityDto {
  @ApiProperty({ format: 'date', description: 'The last complete day in Mexico City. Every series covers the 90 days that end on it.' })
  asOf!: string;

  @ApiProperty()
  activeKcal!: SeriesDto;

  @ApiProperty({ description: AVERAGE })
  totalKcalAvg7!: SeriesDto;

  @ApiProperty()
  steps!: SeriesDto;

  @ApiProperty({ description: AVERAGE })
  stepsAvg7!: SeriesDto;

  @ApiProperty()
  stepsGoal!: number;

  @ApiProperty({ description: 'Minutes asleep; each night belongs to the day it ends.' })
  sleep!: SeriesDto;

  @ApiProperty({ description: AVERAGE })
  sleepAvg7!: SeriesDto;

  @ApiProperty()
  sleepGoalMin!: number;

  @ApiProperty({ type: [FitnessMonthDto], description: 'The last 12 months, oldest first; the current one up to asOf.' })
  fitnessMonthly!: FitnessMonthDto[];

  @ApiProperty({ type: [ActivityDayDto], description: 'Oldest first; a day without data is there with nulls.' })
  last14!: ActivityDayDto[];
}
