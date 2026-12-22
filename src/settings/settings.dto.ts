import { ApiProperty, PartialType } from '@nestjs/swagger';
import { THEMES, type UserSettings } from './user-settings';

/** Body of PUT /settings/hevy. */
export class PutHevyKeyDto {
  @ApiProperty({ description: "The personal API key from Hevy's developer site. Write-only." })
  apiKey!: string;
}

/** Whether a Hevy key is saved. The key itself is never returned. */
export class HevySettingsDto {
  @ApiProperty()
  configured!: boolean;

  @ApiProperty({ type: String, nullable: true, description: 'Last 4 characters of the saved key.' })
  last4!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Hevy username the key belongs to.' })
  hevyUsername!: string | null;
}

/** The user's goals, weight limit and theme. */
export class UserSettingsDto implements UserSettings {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 1440, description: 'Minutes of sleep per night.' })
  sleepGoalMin!: number;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 200_000, description: 'Steps per day.' })
  stepsGoal!: number;

  @ApiProperty({ type: Number, nullable: true, minimum: 1, maximum: 999, description: 'null when no limit is set.' })
  weightLimitKg!: number | null;

  @ApiProperty({ type: 'integer', minimum: 2, maximum: 8, description: 'Weeks above the limit before the alert.' })
  alertWeeks!: number;

  @ApiProperty({ enum: THEMES })
  theme!: UserSettings['theme'];
}

/** Body of PUT /settings: any subset of the settings. */
export class PutUserSettingsDto extends PartialType(UserSettingsDto) {}
