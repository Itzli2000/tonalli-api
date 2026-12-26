import { ApiProperty } from '@nestjs/swagger';
import { LAST_DAY, MetricComparisonDto, PeriodComparisonDto, PeriodDto } from './period.dto';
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

  @ApiProperty({ description: 'Days with data in the days of the period. Today counts in steps, here and in reached, only once the goal is reached.' })
  withData!: number;
}

export class ActivityComparisonsDto {
  @ApiProperty({ description: 'Of total_kcal, active plus basal. Today does not count here nor in steps: the day is not over.' })
  totalKcal!: MetricComparisonDto;

  @ApiProperty()
  steps!: MetricComparisonDto;

  @ApiProperty()
  sleepMin!: MetricComparisonDto;

  @ApiProperty()
  vo2max!: MetricComparisonDto;

  @ApiProperty()
  restingHr!: MetricComparisonDto;

  @ApiProperty()
  hrvSdnn!: MetricComparisonDto;
}

export class ActivityAveragesDto {
  @ApiProperty({ type: Number, nullable: true, description: 'Of total_kcal, active plus basal. Today does not count here nor in steps: the day is not over.' })
  totalKcal!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  steps!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  sleepMin!: number | null;
}

const BARS =
  'Oldest first. In 90d, 9 bars of 7 days and then 27 of one day. Otherwise one per day up to 31 days, one per week up to 26 weeks, ' +
  'and one per calendar month after that. A bar with data in fewer than half of its days is null.';
const AVERAGE = 'Average of the 7 days that end on each day; null with fewer than 4 with data. The steps and energy of today do not count in it. Has no named gaps.';

export class ActivityDto {
  @ApiProperty({ format: 'date', description: LAST_DAY + ' The table of 14 days ends on it; the months end yesterday in every period.' })
  asOf!: string;

  @ApiProperty({ description: 'range is the days of the charts.' })
  period!: PeriodDto;

  @ApiProperty({ type: PeriodComparisonDto, nullable: true, description: 'null without compare=previous.' })
  comparison!: PeriodComparisonDto | null;

  @ApiProperty({ type: ActivityComparisonsDto, nullable: true, description: 'null without compare=previous.' })
  comparisons!: ActivityComparisonsDto | null;

  @ApiProperty({
    required: false,
    description: 'Only in a period by days: the average of its days with data, the same figure as `now` in the comparison and in the report. null without data.',
  })
  averages?: ActivityAveragesDto;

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

  @ApiProperty({ type: [FitnessMonthDto], description: 'The last 12 months, oldest first; the current one up to yesterday, whatever the period.' })
  fitnessMonthly!: FitnessMonthDto[];

  @ApiProperty({ type: [ActivityDayDto], description: 'Oldest first; a day without data is there with nulls.' })
  last14!: ActivityDayDto[];
}
