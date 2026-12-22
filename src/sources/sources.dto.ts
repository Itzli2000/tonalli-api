import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { SourceName, SourceState } from './source-state';

export class SourceDto {
  @ApiProperty({ enum: ['health', 'hevy', 'renpho'] })
  source!: SourceName;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'For the scale, its last upload.' })
  lastDataAt!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Last sync that worked; only Hevy has one.' })
  lastRunAt!: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Last failure, even if a success came after.' })
  lastErrorAt!: Date | null;

  @ApiProperty({
    enum: ['ok', 'behind', 'error', 'never'],
    description: 'behind: Health 36 h without data, Hevy 24 h without a sync, the scale 45 days without an upload.',
  })
  state!: SourceState;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Only in the scale: its latest weigh-in.',
  })
  lastMeasuredAt?: Date | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Only in Hevy: the start of its latest workout that is not deleted.',
  })
  lastWorkoutAt?: Date | null;
}
