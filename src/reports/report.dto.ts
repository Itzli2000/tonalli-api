import { ApiProperty } from '@nestjs/swagger';
import { StageSummaryDto } from '../stages/stages.dto';
import { LAST_DAY, MetricComparisonDto } from './period.dto';
import { RangeDto } from './series.dto';

export const REPORT_METRICS = [
  'weight', 'bodyFat', 'muscleMass', 'fatMass', 'visceralFat', 'steps', 'totalKcal', 'sleepMin', 'vo2max', 'restingHr', 'hrvSdnn', 'strengthSessions', 'sets',
] as const;
export type ReportMetricKey = (typeof REPORT_METRICS)[number];

export class ReportSideDto {
  @ApiProperty({ type: RangeDto, nullable: true, description: 'null with 0 weeks. In first_last, as comparison in the screens.' })
  range!: RangeDto | null;

  @ApiProperty({ type: 'integer', description: 'Complete weeks used. In first_last, 1 or 0. In a period by days, the whole weeks that fit in days.' })
  weeks!: number;

  @ApiProperty({ required: false, type: 'integer', description: 'Only in a period by days: the days of range.' })
  days?: number;

  @ApiProperty({ type: StageSummaryDto, nullable: true, description: 'null by periods.' })
  stage!: StageSummaryDto | null;
}

export class StartEndDto {
  @ApiProperty({ description: 'The average of the first week with data of the stage.' })
  start!: number;

  @ApiProperty({ description: 'That of the last one.' })
  end!: number;
}

export class StagesStartEndDto {
  @ApiProperty({ type: StartEndDto, nullable: true, description: 'null without two different weeks with data.' })
  before!: StartEndDto | null;

  @ApiProperty({ type: StartEndDto, nullable: true, description: 'null without two different weeks with data.' })
  now!: StartEndDto | null;
}

export class ReportMetricDto extends MetricComparisonDto {
  @ApiProperty({ enum: REPORT_METRICS, description: 'sets is "Todas" of Entrenos: each set once.' })
  key!: ReportMetricKey;

  @ApiProperty({
    type: StagesStartEndDto,
    nullable: true,
    description: 'null unless two stages are compared and the metric is one of the five of Cuerpo (weight, bodyFat, muscleMass, fatMass, visceralFat) with status ok.',
  })
  startEnd!: StagesStartEndDto | null;
}

export class ReportDto {
  @ApiProperty({ format: 'date', description: LAST_DAY + ' By stages, yesterday.' })
  asOf!: string;

  @ApiProperty({ required: false, enum: ['day'], description: 'day when the period goes by days, as period.unit in the screens. Not sent in the rest.' })
  unit?: 'day';

  @ApiProperty({ enum: ['average', 'first_last'] })
  kind!: 'average' | 'first_last';

  @ApiProperty({ description: 'Antes.' })
  before!: ReportSideDto;

  @ApiProperty({ description: 'Ahora.' })
  now!: ReportSideDto;

  @ApiProperty({ type: [ReportMetricDto], description: 'Always the 13, in this order: ' + REPORT_METRICS.join(', ') + '.' })
  metrics!: ReportMetricDto[];
}
