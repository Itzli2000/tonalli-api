import { ApiProperty } from '@nestjs/swagger';

/** Shape every chart uses (tech spec 11.2). Days are YYYY-MM-DD. */
export class RangeDto {
  @ApiProperty({ format: 'date' })
  from!: string;

  @ApiProperty({ format: 'date' })
  to!: string;
}

export class PointDto {
  @ApiProperty({ format: 'date', description: 'The day, or the Monday of the week.' })
  date!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'null means no data, and is never drawn as a value. A line breaks there, except in a series by days, ' +
      'where it may join the two neighbours of a gap of fewer than 7 days.',
  })
  value!: number | null;

  @ApiProperty({ required: false, description: 'Few days with data behind this value.' })
  lowConfidence?: boolean;
}

export class GapDto extends RangeDto {
  @ApiProperty({ enum: ['no_weigh_ins', 'no_watch_data'] })
  kind!: 'no_weigh_ins' | 'no_watch_data';

  @ApiProperty({ description: 'Text for the user, in Spanish.' })
  label!: string;
}

export class SeriesDto {
  @ApiProperty()
  range!: RangeDto;

  @ApiProperty({ type: [PointDto] })
  points!: PointDto[];

  @ApiProperty({ type: [GapDto] })
  gaps!: GapDto[];
}

export class ComparisonDto {
  @ApiProperty({ enum: ['ok', 'no_data_to_compare'] })
  status!: 'ok' | 'no_data_to_compare';

  @ApiProperty({ type: Number, nullable: true })
  previous!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Current minus previous, as both are shown.' })
  delta!: number | null;

  @ApiProperty({ enum: ['4w', '30d', 'month'] })
  window!: '4w' | '30d' | 'month';
}
