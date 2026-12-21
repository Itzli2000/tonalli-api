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

export class BestSetDto {
  @ApiProperty({ type: Number, nullable: true })
  weightKg!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  reps!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  durationS!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  distanceM!: number | null;
}

export class WorkoutExerciseDto {
  @ApiProperty({ type: 'integer', description: 'Its place in the session, from 0. An exercise done twice comes twice.' })
  position!: number;

  @ApiProperty()
  templateId!: string;

  @ApiProperty({ description: 'As Hevy sends it.' })
  title!: string;

  @ApiProperty({ type: 'integer', description: 'Without warm-ups.' })
  sets!: number;

  @ApiProperty({ type: BestSetDto, nullable: true, description: 'Highest weight × repetitions; null with only warm-ups.' })
  best!: BestSetDto | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Warm-ups included; null when no set has weight and repetitions.' })
  volumeKg!: number | null;

  @ApiProperty({ description: 'Whether Ejercicio opens for it: only exercises of weight and repetitions.' })
  hasDetail!: boolean;
}

export class WorkoutDetailDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, nullable: true })
  title!: string | null;

  @ApiProperty({ format: 'date', description: 'The day it started in Mexico City.' })
  day!: string;

  @ApiProperty({ type: 'integer' })
  durationMin!: number;

  @ApiProperty({ type: 'integer', nullable: true, description: 'As in the list: without warm-ups, null for watch.' })
  sets!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Sum of its exercises, as they are shown.' })
  volumeKg!: number | null;

  @ApiProperty({ type: [WorkoutExerciseDto], description: 'Empty for a watch workout.' })
  exercises!: WorkoutExerciseDto[];
}
