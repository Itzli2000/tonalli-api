import { ApiProperty } from '@nestjs/swagger';
import { MetricComparisonDto, PeriodComparisonDto, PeriodDto } from './period.dto';
import { SeriesDto } from './series.dto';
import { StageSummaryDto } from '../stages/stages.dto';

export class LatestWeekDto {
  @ApiProperty()
  value!: number;

  @ApiProperty({ format: 'date', description: 'Its Monday.' })
  weekStart!: string;

  @ApiProperty({ description: 'Fewer than 3 days with data.' })
  lowConfidence!: boolean;
}

export class UsualRangeDto {
  @ApiProperty()
  low!: number;

  @ApiProperty()
  high!: number;
}

export class BodyFatChangeDto {
  @ApiProperty({ description: 'Last week with data minus the first one, as both are shown.' })
  delta!: number;

  @ApiProperty({ type: 'integer', description: 'Weeks between the two.' })
  weeks!: number;
}

class BodyMetricDto {
  @ApiProperty({ type: LatestWeekDto, nullable: true, description: 'The last complete week with data.' })
  latest!: LatestWeekDto | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Average of the days with data in the weeks of the period.' })
  average!: number | null;

  @ApiProperty({ type: SeriesDto, nullable: true, description: 'The complete weeks of the period; null without any.' })
  series!: SeriesDto | null;

  @ApiProperty({ type: SeriesDto, nullable: true, description: 'Only in 7d: the four weeks before, to draw in grey. They count for nothing else.' })
  context!: SeriesDto | null;

  @ApiProperty({ type: MetricComparisonDto, nullable: true, description: 'null without compare=previous.' })
  comparison!: MetricComparisonDto | null;
}

export class BodyWeightDto extends BodyMetricDto {
  @ApiProperty({ type: Number, nullable: true })
  limitKg!: number | null;

  @ApiProperty({ type: UsualRangeDto, nullable: true, description: 'Middle half of the weeks of the period; null with fewer than 4 with data.' })
  usualRange!: UsualRangeDto | null;
}

export class BodyFatDto extends BodyMetricDto {
  @ApiProperty({ type: BodyFatChangeDto, nullable: true, description: 'null with fewer than 2 weeks with data.' })
  change!: BodyFatChangeDto | null;
}

export class CompositionMetricDto extends BodyFatDto {}

export class CompositionDto {
  @ApiProperty({ type: CompositionMetricDto, description: 'Weight times body fat of the morning weigh-in, in kg.' })
  fatMass!: CompositionMetricDto;

  @ApiProperty({ type: CompositionMetricDto, description: 'From the scale, in kg. Same weeks as fatMass, null where there is no data.' })
  muscleMass!: CompositionMetricDto;
}

export class BodyDto {
  @ApiProperty({ format: 'date', description: 'The last complete day in Mexico City; nothing after it counts.' })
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
    type: [StageSummaryDto],
    description: 'The stages that touch the weeks of the period, oldest first, with their real dates. Empty in 7d and without a complete week.',
  })
  stages!: StageSummaryDto[];
}
