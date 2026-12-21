import { ApiProperty } from '@nestjs/swagger';

export class WorkoutRowDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    enum: ['hevy', 'hevy_and_watch', 'watch'],
    description: 'hevy_and_watch when the copy in Health has a heart rate. watch is any workout that is not from Hevy.',
  })
  source!: 'hevy' | 'hevy_and_watch' | 'watch';

  @ApiProperty({ example: 'walking' })
  activityType!: string;

  @ApiProperty({ type: String, nullable: true, description: 'Only Hevy workouts have one.' })
  title!: string | null;

  @ApiProperty({ format: 'date', description: 'The day it started in Mexico City.' })
  day!: string;

  @ApiProperty({ type: 'integer' })
  durationMin!: number;

  @ApiProperty({ type: 'integer', nullable: true, description: 'Without warm-ups; null for watch.' })
  sets!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  activeKcal!: number | null;
}

export class WorkoutPageDto {
  @ApiProperty({ type: [WorkoutRowDto], description: 'Newest first, 20 at most, today included.' })
  items!: WorkoutRowDto[];

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Send it as `after` for the next page; null on the last one.' })
  nextAfter!: string | null;
}
