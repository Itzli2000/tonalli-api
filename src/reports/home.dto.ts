import { ApiProperty } from '@nestjs/swagger';
import { ComparisonDto, SeriesDto } from './series.dto';

class IndicatorDto {
  @ApiProperty({ type: Number, nullable: true, description: 'null means no data; 0 is a value.' })
  value!: number | null;

  @ApiProperty({ enum: ['kg', '%', 'kcal', 'min', 'steps', 'sessions'] })
  unit!: 'kg' | '%' | 'kcal' | 'min' | 'steps' | 'sessions';
}

export class ComparedIndicatorDto extends IndicatorDto {
  @ApiProperty()
  comparison!: ComparisonDto;
}

export class WeeklyIndicatorDto extends ComparedIndicatorDto {
  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'Last day with data in the week shown.' })
  asOf!: string | null;

  @ApiProperty({ description: 'The week shown ended more than 7 days ago.' })
  stale!: boolean;
}

export class GoalIndicatorDto extends IndicatorDto {
  @ApiProperty()
  goal!: number;
}

export class HomeIndicatorsDto {
  @ApiProperty({ description: 'Average of the latest week with weigh-ins, against 4 weeks earlier.' })
  weight!: WeeklyIndicatorDto;

  @ApiProperty({ description: 'The same, for body fat.' })
  bodyFat!: WeeklyIndicatorDto;

  @ApiProperty({ description: 'Average total energy of 30 days, against the 30 before.' })
  energy!: ComparedIndicatorDto;

  @ApiProperty({ description: 'Average of 14 nights.' })
  sleep!: GoalIndicatorDto;

  @ApiProperty({ description: 'Average of 30 days.' })
  steps!: GoalIndicatorDto;

  @ApiProperty({ description: 'This calendar month up to asOf, against all of last month.' })
  strength!: ComparedIndicatorDto;
}

export class WeightAlertDto {
  @ApiProperty({ type: 'integer', description: 'Complete weeks in a row above the limit, skipping those without weigh-ins.' })
  weeksAbove!: number;

  @ApiProperty()
  limitKg!: number;

  @ApiProperty({ format: 'date', description: 'Monday of the first of those weeks.' })
  since!: string;
}

export class StaleSourceDto {
  @ApiProperty({ enum: ['health', 'hevy'] })
  source!: 'health' | 'hevy';

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastDataAt!: Date | null;
}

export class HomeDto {
  @ApiProperty({ format: 'date', description: 'The last complete day in Mexico City; nothing after it counts.' })
  asOf!: string;

  @ApiProperty()
  indicators!: HomeIndicatorsDto;

  @ApiProperty({ type: Number, nullable: true, description: 'Negative above the limit; null without a limit or a weight.' })
  marginToLimitKg!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  weightLimitKg!: number | null;

  @ApiProperty({ description: 'The last 12 complete weeks.' })
  weightSeries!: SeriesDto;

  @ApiProperty({ description: 'Text for the user, in Spanish.' })
  summary!: string;

  @ApiProperty({ type: WeightAlertDto, nullable: true, description: 'null when the alert does not apply.' })
  weightAlert!: WeightAlertDto | null;

  @ApiProperty({
    type: [StaleSourceDto],
    description: 'Health after 36 h without data; Hevy when its sync fails or has not run in 24 h. Never the scale.',
  })
  staleSources!: StaleSourceDto[];
}
