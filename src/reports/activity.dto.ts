import { ApiProperty } from '@nestjs/swagger';
import { RangeDto, SeriesDto } from './series.dto';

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

export class ActivityBarDto extends RangeDto {
  @ApiProperty({ type: Number, nullable: true, description: 'The day, or the average of the days with data of the bar.' })
  value!: number | null;

  @ApiProperty({ enum: ['day', 'week', 'month'], description: 'How the bar is grouped: the dates of a cut week can be those of one day.' })
  unit!: 'day' | 'week' | 'month';
}

export class GoalCountDto {
  @ApiProperty()
  reached!: number;

  @ApiProperty({ description: 'Days with data in the 90 days.' })
  withData!: number;
}

const BARS = 'Oldest first: 9 bars of 7 days, then 27 of one day. A week with fewer than 4 days with data is null.';
const AVERAGE = 'Average of the 7 days that end on each day; null with fewer than 4 with data. Has no named gaps.';

export class ActivityDto {
  @ApiProperty({ format: 'date', description: 'The last complete day in Mexico City. Every series covers the 90 days that end on it.' })
  asOf!: string;

  @ApiProperty()
  activeKcal!: SeriesDto;

  @ApiProperty({ type: [ActivityBarDto], description: BARS })
  activeKcalBars!: ActivityBarDto[];

  @ApiProperty({ description: AVERAGE })
  totalKcalAvg7!: SeriesDto;

  @ApiProperty()
  steps!: SeriesDto;

  @ApiProperty({ type: [ActivityBarDto], description: BARS })
  stepsBars!: ActivityBarDto[];

  @ApiProperty({ description: AVERAGE })
  stepsAvg7!: SeriesDto;

  @ApiProperty()
  stepsGoal!: number;

  @ApiProperty()
  stepsGoalDays!: GoalCountDto;

  @ApiProperty({ description: 'Minutes asleep; each night belongs to the day it ends.' })
  sleep!: SeriesDto;

  @ApiProperty({ type: [ActivityBarDto], description: BARS })
  sleepBars!: ActivityBarDto[];

  @ApiProperty({ description: AVERAGE })
  sleepAvg7!: SeriesDto;

  @ApiProperty()
  sleepGoalMin!: number;

  @ApiProperty()
  sleepGoalNights!: GoalCountDto;

  @ApiProperty({ type: [FitnessMonthDto], description: 'The last 12 months, oldest first; the current one up to asOf.' })
  fitnessMonthly!: FitnessMonthDto[];

  @ApiProperty({ type: [ActivityDayDto], description: 'Oldest first; a day without data is there with nulls.' })
  last14!: ActivityDayDto[];
}
