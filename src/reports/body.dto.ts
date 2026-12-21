import { ApiProperty } from '@nestjs/swagger';
import { SeriesDto } from './series.dto';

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

  @ApiProperty({ type: Number, nullable: true, description: 'Average of the days with data in the series.' })
  average!: number | null;

  @ApiProperty({ description: 'The last 13 complete weeks.' })
  series!: SeriesDto;
}

export class BodyWeightDto extends BodyMetricDto {
  @ApiProperty({ type: Number, nullable: true })
  limitKg!: number | null;

  @ApiProperty({ type: UsualRangeDto, nullable: true, description: 'Middle half of the weeks; null with fewer than 4 with data.' })
  usualRange!: UsualRangeDto | null;
}

export class BodyFatDto extends BodyMetricDto {
  @ApiProperty({ type: BodyFatChangeDto, nullable: true, description: 'null with fewer than 2 weeks with data.' })
  change!: BodyFatChangeDto | null;
}

export class BodyDto {
  @ApiProperty({ format: 'date', description: 'The last complete day in Mexico City; nothing after it counts.' })
  asOf!: string;

  @ApiProperty()
  weight!: BodyWeightDto;

  @ApiProperty()
  bodyFat!: BodyFatDto;
}
