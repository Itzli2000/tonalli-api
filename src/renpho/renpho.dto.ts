import { ApiProperty } from '@nestjs/swagger';

/** What an upload of the scale CSV did (M8 design 5.4). `stored` and `duplicate` count weigh-ins, not values. */
export class RenphoUploadDto {
  @ApiProperty({ type: 'integer' })
  rowsRead!: number;

  @ApiProperty({ type: 'integer', description: 'Rows without a readable date, time or value.' })
  rowsSkipped!: number;

  @ApiProperty({ type: 'integer', description: 'New weigh-ins.' })
  stored!: number;

  @ApiProperty({ type: 'integer', description: 'Weigh-ins already stored, plus rows that repeat one of the file.' })
  duplicate!: number;

  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'Local day of the first weigh-in of the file.' })
  from!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'Local day of the last one.' })
  to!: string | null;

  @ApiProperty({ description: 'The same file was already uploaded: it was not read again, so the counts are 0.' })
  duplicateFile!: boolean;
}
