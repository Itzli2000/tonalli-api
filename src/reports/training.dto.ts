import { ApiProperty } from '@nestjs/swagger';
import type { MuscleGroup } from '../rules/muscle-groups';

export class TrainingMonthDto {
  @ApiProperty({ example: '2026-01', description: 'YYYY-MM.' })
  month!: string;

  @ApiProperty({ type: 'integer', nullable: true, description: 'The same count as Inicio.' })
  strength!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  cardio!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  other!: number | null;

  @ApiProperty({ type: 'integer', nullable: true, description: 'Sum of the three.' })
  total!: number | null;
}

export class MuscleGroupSetsDto {
  @ApiProperty({ enum: ['legs', 'back', 'chest', 'shoulders', 'arms', 'core', 'other'] })
  group!: MuscleGroup;

  @ApiProperty({ description: 'One decimal. A set counts 1 for its main group and 0.5 for each secondary one.' })
  setsPerWeek!: number;
}

export class MuscleSetsDto {
  @ApiProperty({ type: 'integer', description: 'Complete weeks behind the average: 13, or fewer since the first Hevy workout.' })
  weeks!: number;

  @ApiProperty({ type: [MuscleGroupSetsDto], description: 'Most sets first. Always the six groups; other only above 0.' })
  groups!: MuscleGroupSetsDto[];
}

export class HevyStateDto {
  @ApiProperty({ description: 'Whether a key is saved.' })
  connected!: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'The last sync that worked.' })
  lastRunAt!: Date | null;

  @ApiProperty({ description: 'The last sync failed, or none has worked in 24 hours.' })
  failing!: boolean;
}

export class TrainingDto {
  @ApiProperty({ format: 'date', description: 'The last complete day in Mexico City; nothing after it counts.' })
  asOf!: string;

  @ApiProperty({
    type: [TrainingMonthDto],
    description: 'Six months, oldest first, up to asOf. null before the first day with data; 0 is a month without workouts.',
  })
  months!: TrainingMonthDto[];

  @ApiProperty({ type: MuscleSetsDto, nullable: true, description: 'null without Hevy workouts in those weeks.' })
  muscles!: MuscleSetsDto | null;

  @ApiProperty()
  hevy!: HevyStateDto;
}
