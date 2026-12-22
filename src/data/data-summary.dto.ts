import { ApiProperty } from '@nestjs/swagger';
import type { SourceName } from '../sources/source-state';

export class DataSourceSummaryDto {
  @ApiProperty({ enum: ['health', 'hevy', 'renpho'] })
  source!: SourceName;

  @ApiProperty({ type: 'integer', description: 'Health: days with data. Hevy: workouts that are not deleted. The scale: weigh-ins.' })
  count!: number;

  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'In Mexico City; null without data.' })
  firstDay!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'In Mexico City; null without data.' })
  lastDay!: string | null;
}

export class DataSummaryDto {
  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'The earliest of the three; null without data.' })
  firstDay!: string | null;

  @ApiProperty({ type: [DataSourceSummaryDto], description: 'Always the three: health, hevy, renpho.' })
  sources!: DataSourceSummaryDto[];
}
