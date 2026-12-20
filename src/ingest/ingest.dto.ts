import { ApiProperty } from '@nestjs/swagger';

/** What an ingestion answers. */
export class IngestReceiptDto {
  @ApiProperty({ description: 'True when this body was cleaned into the Health tables now.' })
  stored!: boolean;

  @ApiProperty({ description: 'True when the same body had already been received and cleaned: nothing changed.' })
  duplicate!: boolean;
}
