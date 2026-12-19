import { ApiProperty } from '@nestjs/swagger';

/** Body of `GET /health` when the API and the database answer. */
export class HealthOkDto {
  @ApiProperty({ enum: ['ok'] })
  status!: 'ok';

  @ApiProperty({ enum: ['up'] })
  db!: 'up';
}

/** Body of `GET /health` when the database does not answer (503). */
export class HealthDownDto {
  @ApiProperty({ enum: ['error'] })
  status!: 'error';

  @ApiProperty({ enum: ['down'] })
  db!: 'down';
}
