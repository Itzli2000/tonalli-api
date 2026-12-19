import { ApiProperty } from '@nestjs/swagger';

/** The signed-in user, as the web app sees it. */
export class MeDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'email' })
  email!: string;
}
