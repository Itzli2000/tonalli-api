import { ApiProperty } from '@nestjs/swagger';

export class ExerciseRangeDto {
  @ApiProperty({ format: 'date' })
  from!: string;

  @ApiProperty({ format: 'date', description: 'Today in Mexico City: a finished session is complete.' })
  to!: string;
}

export class HeaviestDto {
  @ApiProperty()
  weightKg!: number;

  @ApiProperty({ format: 'date' })
  day!: string;
}

export class OneRepMaxDto {
  @ApiProperty({ description: 'Estimated with Epley, from sets of 1 to 15 repetitions.' })
  kg!: number;

  @ApiProperty({ format: 'date' })
  day!: string;
}

export class RecordSetDto {
  @ApiProperty()
  weightKg!: number;

  @ApiProperty({ type: 'integer' })
  reps!: number;

  @ApiProperty({ format: 'date' })
  day!: string;
}

/** Warm-ups never count. Each record has the first day it was reached. */
export class ExerciseRecordsDto {
  @ApiProperty({ type: HeaviestDto, nullable: true })
  heaviest!: HeaviestDto | null;

  @ApiProperty({ type: OneRepMaxDto, nullable: true, description: 'null when no set has 1 to 15 repetitions.' })
  oneRepMax!: OneRepMaxDto | null;

  @ApiProperty({ type: RecordSetDto, nullable: true, description: 'Highest weight × repetitions.' })
  bestSet!: RecordSetDto | null;
}

export class ExerciseSessionDto {
  @ApiProperty({ format: 'uuid' })
  workoutId!: string;

  @ApiProperty({ format: 'date', description: 'The day it started in Mexico City.' })
  day!: string;

  @ApiProperty({ type: Number, nullable: true, description: 'The best of the session; null when no set has 1 to 15 repetitions.' })
  oneRepMaxKg!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Without warm-ups.' })
  heaviestKg!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Warm-ups included; null when no set has weight and repetitions.' })
  volumeKg!: number | null;

  @ApiProperty({ description: 'Whether its 1RM is above every earlier session of the whole history. The first one is not a record.' })
  isRecord!: boolean;
}

/** Every weight comes in kilos with one decimal at most, and records compare those rounded weights. */
export class ExerciseDto {
  @ApiProperty()
  templateId!: string;

  @ApiProperty({ description: 'As Hevy sends it.' })
  title!: string;

  @ApiProperty({ example: 'chest' })
  primaryMuscle!: string;

  @ApiProperty({ type: [String], example: ['triceps'] })
  secondaryMuscles!: string[];

  @ApiProperty({ type: ExerciseRangeDto, description: 'The 90 days of `sessions`.' })
  range!: ExerciseRangeDto;

  @ApiProperty({ format: 'date', description: 'The day of the last session of the whole history.' })
  lastDay!: string;

  @ApiProperty({ type: ExerciseRecordsDto, description: 'Of the whole history, not only of the range.' })
  records!: ExerciseRecordsDto;

  @ApiProperty({ type: [ExerciseSessionDto], description: 'Oldest first, one per workout; empty without sessions in the range.' })
  sessions!: ExerciseSessionDto[];
}
