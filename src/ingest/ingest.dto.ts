import { ApiProperty } from '@nestjs/swagger';

/** What the ingestion stub answers: it counts, it stores nothing (M3). */
export class IngestReceiptDto {
  @ApiProperty({ enum: [true] })
  received!: true;

  @ApiProperty({ description: 'Entries in data.metrics.' })
  metrics!: number;

  @ApiProperty({ description: 'Entries in data.workouts.' })
  workouts!: number;
}
