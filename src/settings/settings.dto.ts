import { ApiProperty } from '@nestjs/swagger';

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
