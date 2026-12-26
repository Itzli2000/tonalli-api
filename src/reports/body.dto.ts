import { ApiProperty } from '@nestjs/swagger';
import { RENPHO_METRICS, type RenphoMetric } from '../renpho/renpho-csv';
import { LAST_DAY, MetricComparisonDto, PeriodComparisonDto, PeriodDto } from './period.dto';
import { SeriesDto } from './series.dto';
import { StageSummaryDto } from '../stages/stages.dto';

export class LatestWeekDto {
  @ApiProperty()
  value!: number;

  @ApiProperty({ format: 'date', description: 'Its Monday; in a period by days, the one of the week of day.' })
  weekStart!: string;

  @ApiProperty({ description: 'Fewer than 3 days with data. false in a period by days.' })
  lowConfidence!: boolean;

  @ApiProperty({ required: false, format: 'date', description: 'Only in a period by days: the day of value.' })
  day?: string;
}

export class UsualRangeDto {
  @ApiProperty()
  low!: number;

  @ApiProperty()
  high!: number;
}

export class BodyFatChangeDto {
  @ApiProperty({ description: 'Last week with data minus the first one, as both are shown; in a period by days, last day minus first.' })
  delta!: number;

  @ApiProperty({ type: 'integer', description: 'Whole weeks between the two.' })
  weeks!: number;

  @ApiProperty({ required: false, type: 'integer', description: 'Only in a period by days: the days between the two.' })
  days?: number;
}

export class BodyMetricDto {
  @ApiProperty({ type: LatestWeekDto, nullable: true, description: 'The last complete week with data; in a period by days, the last day with data.' })
  latest!: LatestWeekDto | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Average of the days with data of the period: a day without data is not divided by.' })
  average!: number | null;

  @ApiProperty({ required: false, type: 'integer', description: 'Only in a period by days: the days with data behind average.' })
  daysWithData?: number;

  @ApiProperty({ type: SeriesDto, nullable: true, description: 'One point per complete week of the period, null without any; in a period by days, one per day.' })
  series!: SeriesDto | null;

  @ApiProperty({ type: SeriesDto, nullable: true, description: 'Always null since 7d goes by days.' })
  context!: SeriesDto | null;

  @ApiProperty({ type: MetricComparisonDto, nullable: true, description: 'null without compare=previous.' })
  comparison!: MetricComparisonDto | null;
}

export class BodyWeightDto extends BodyMetricDto {
  @ApiProperty({ type: Number, nullable: true })
  limitKg!: number | null;

  @ApiProperty({ type: UsualRangeDto, nullable: true, description: 'Middle half of the weeks of the period, null with fewer than 4 with data; in a period by days, of its days, null with fewer than 8.' })
  usualRange!: UsualRangeDto | null;
}

export class BodyFatDto extends BodyMetricDto {
  @ApiProperty({ type: BodyFatChangeDto, nullable: true, description: 'null with fewer than 2 weeks with data, or 2 days in a period by days.' })
  change!: BodyFatChangeDto | null;
}

export class CompositionMetricDto extends BodyFatDto {}

export class CompositionDto {
  @ApiProperty({ type: CompositionMetricDto, description: 'Weight times body fat of the morning weigh-in, in kg.' })
  fatMass!: CompositionMetricDto;

  @ApiProperty({ type: CompositionMetricDto, description: 'From the scale, in kg. Same points as fatMass, null where there is no data.' })
  muscleMass!: CompositionMetricDto;
}

export class ScaleMetricDto {
  @ApiProperty({ enum: RENPHO_METRICS })
  key!: RenphoMetric;

  @ApiProperty({ type: Number, nullable: true, description: 'Of the latest day with a morning value; whole for BMR and metabolic age.' })
  value!: number | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  day!: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'value minus the one of previousDay.' })
  change!: number | null;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'The day closest to 30 days before, from 15 to 45; null without one.',
  })
  previousDay!: string | null;
}

export class ScaleLatestDto {
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'The last upload of the scale CSV.' })
  uploadedAt!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', description: 'The last weigh-in in the uploads, of any hour.' })
  lastMeasuredAt!: Date;

  @ApiProperty({ description: 'More than 45 days without an upload, even if a later one failed (GET /sources answers error then).' })
  behind!: boolean;

  @ApiProperty({
    type: String, format: 'date', nullable: true,
    description: 'The first day with muscle mass in the whole history, whatever the period; null without any.',
  })
  muscleMassSince!: string | null;

  @ApiProperty({ type: [ScaleMetricDto], description: 'The 7 metrics of the scale, always in the same order.' })
  metrics!: ScaleMetricDto[];
}

export class BodyDto {
  @ApiProperty({ format: 'date', description: LAST_DAY })
  asOf!: string;

  @ApiProperty()
  period!: PeriodDto;

  @ApiProperty({ type: PeriodComparisonDto, nullable: true, description: 'null without compare=previous.' })
  comparison!: PeriodComparisonDto | null;

  @ApiProperty()
  weight!: BodyWeightDto;

  @ApiProperty()
  bodyFat!: BodyFatDto;

  @ApiProperty()
  composition!: CompositionDto;

  @ApiProperty({
    type: ScaleLatestDto,
    nullable: true,
    description: 'The latest analysis of the scale up to today, the same in every period; null before any upload.',
  })
  scaleLatest!: ScaleLatestDto | null;

  @ApiProperty({
    type: [StageSummaryDto],
    description: 'The stages that touch the range of the period, oldest first, with their real dates. Empty in 7d and without a complete week.',
  })
  stages!: StageSummaryDto[];
}
