import { ApiProperty } from '@nestjs/swagger';

/** Body of POST /auth/login. passport-local reads it before any validation pipe. */
export class LoginDto {
  @ApiProperty({ format: 'email', example: 'user@example.com' })
  email!: string;

  @ApiProperty({ minLength: 12 })
  password!: string;
}
