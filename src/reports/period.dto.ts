import { applyDecorators } from '@nestjs/common';
import { ApiBadRequestResponse, ApiProperty, ApiQuery } from '@nestjs/swagger';
import { ApiErrorDto } from '../common/api-error';
import { PERIOD_KEYS, type PeriodKey } from '../rules/period';
import { RangeDto } from './series.dto';

/** What asOf is in the three screens and the report. */
export const LAST_DAY =
  'The last day that counts, in Mexico City: today in 7d and 30d, and yesterday, the last complete day, in the rest.';

const STATUSES = ['ok', 'no_data_to_compare'] as const;

export class PeriodDto {
  @ApiProperty({ enum: PERIOD_KEYS })
  key!: PeriodKey;

  @ApiProperty({
    required: false,
    enum: ['day'],
    description: 'day in 7d, 30d and custom up to 31 days: every figure comes from the days of range. Not sent in the rest, which go by complete weeks.',
  })
  unit?: 'day';

  @ApiProperty({ type: RangeDto, nullable: true, description: 'What the charts cover; null when they are by weeks and none is complete.' })
  range!: RangeDto | null;

  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'First day with data of the screen, whatever the period; null without any.' })
  firstDay!: string | null;
}

export class PeriodComparisonDto {
  @ApiProperty({ enum: ['average', 'first_last'], description: 'Average against average (of whole weeks, or of days with period.unit day), or the first week with data against the last one.' })
  kind!: 'average' | 'first_last';

  @ApiProperty({ type: RangeDto, nullable: true, description: 'In first_last, the earliest week of the metrics that compare.' })
  beforeRange!: RangeDto | null;

  @ApiProperty({ type: RangeDto, nullable: true, description: 'In first_last, the latest week of the metrics that compare.' })
  nowRange!: RangeDto | null;
}

class ComparedDto {
  @ApiProperty({ enum: STATUSES })
  status!: (typeof STATUSES)[number];

  @ApiProperty({ type: RangeDto, nullable: true })
  beforeRange!: RangeDto | null;

  @ApiProperty({ type: RangeDto, nullable: true })
  nowRange!: RangeDto | null;
}

export class MetricComparisonDto extends ComparedDto {
  @ApiProperty({ type: Number, nullable: true })
  before!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  now!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Now minus before, as both are shown.' })
  change!: number | null;
}

export class ComparisonRowDto {
  @ApiProperty()
  key!: string;

  @ApiProperty()
  before!: number;

  @ApiProperty()
  now!: number;

  @ApiProperty({ description: 'Now minus before, as both are shown.' })
  change!: number;
}

export class RowsComparisonDto extends ComparedDto {
  @ApiProperty({ type: [ComparisonRowDto], description: 'Empty with no_data_to_compare.' })
  rows!: ComparisonRowDto[];
}

/** Documents `period`, and `compare` where the route takes it, and the 400 of both. */
export function ApiPeriodQuery({ compare }: { compare: boolean }): MethodDecorator {
  const decorators = [
    ApiQuery({
      name: 'period',
      required: false,
      enum: PERIOD_KEYS,
      description: '90d by default. 7d and 30d are the last days, today included; custom up to 31 days is exactly its dates. The rest end yesterday.',
    }),
    ApiQuery({ name: 'from', required: false, schema: { type: 'string', format: 'date' }, description: 'Only with period=custom, which needs it.' }),
    ApiQuery({
      name: 'to',
      required: false,
      schema: { type: 'string', format: 'date' },
      description: 'Only with period=custom, which needs it. Not after yesterday, nor more than 1,830 days after from.',
    }),
    ApiBadRequestResponse({ type: ApiErrorDto, description: 'A malformed or repeated parameter (INVALID_PERIOD).' }),
  ];
  if (compare) {
    decorators.push(
      ApiQuery({ name: 'compare', required: false, enum: ['previous', 'none'], description: 'none by default. previous compares with as many days or weeks before, or the first week with the last one.' }),
    );
  }
  return applyDecorators(...decorators);
}
