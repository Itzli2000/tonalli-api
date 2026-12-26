import { ApiProperty } from '@nestjs/swagger';
import type { MuscleGroup } from '../rules/muscle-groups';
import { LAST_DAY, PeriodComparisonDto, PeriodDto, RowsComparisonDto } from './period.dto';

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
  @ApiProperty({ type: 'integer', description: 'Complete weeks of the period behind the average, from the week of the first Hevy workout on; the whole weeks in days in a period by days.' })
  weeks!: number;

  @ApiProperty({
    required: false,
    type: 'integer',
    description: 'Only in a period by days: its days from the first Hevy workout on. setsPerWeek is their total, divided by them and by 7 days a week.',
  })
  days?: number;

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
  @ApiProperty({ format: 'date', description: LAST_DAY })
  asOf!: string;

  @ApiProperty({
    type: [TrainingMonthDto],
    description:
      'Oldest first, up to yesterday whatever the period: 6 months, the months of the year in ytd and 12 in all. null before the first day with data; 0 is a month without workouts.',
  })
  months!: TrainingMonthDto[];

  @ApiProperty({
    type: MuscleSetsDto,
    nullable: true,
    description: 'null without a Hevy workout up to the end of the period, or without a complete week in a period by weeks. A week or a day without sets is 0.',
  })
  muscles!: MuscleSetsDto | null;

  @ApiProperty()
  hevy!: HevyStateDto;

  @ApiProperty({ type: PeriodDto, description: 'range is what muscles and the comparison cover: whole weeks, or the days in a period by days.' })
  period!: PeriodDto;

  @ApiProperty({ type: PeriodComparisonDto, nullable: true, description: 'null without compare.' })
  comparison!: PeriodComparisonDto | null;

  @ApiProperty({ type: RowsComparisonDto, nullable: true, description: 'strength, cardio and other per week. null without compare.' })
  workoutsComparison!: RowsComparisonDto | null;

  @ApiProperty({
    type: RowsComparisonDto,
    nullable: true,
    description: 'Sets per week: all first, then the groups in the order of muscles; other only above 0 on a side. null without compare.',
  })
  setsComparison!: RowsComparisonDto | null;
}
