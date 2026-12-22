import { HttpException, HttpStatus } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Machine-readable error codes. Stable: the web app maps each one to Spanish text. */
export const API_ERROR_CODES = [
  'UNAUTHENTICATED',
  'INVALID_CREDENTIALS',
  'INVALID_INGEST_TOKEN',
  'FORBIDDEN_ORIGIN',
  'NOT_FOUND',
  'RATE_LIMITED',
  'PAYLOAD_TOO_LARGE',
  'INVALID_PAYLOAD',
  'INVALID_PERIOD',
  'INVALID_HEVY_KEY',
  'HEVY_UNAVAILABLE',
  'HEVY_NOT_CONFIGURED',
  'SYNC_IN_PROGRESS',
  'STAGE_OVERLAP',
  'CONFIRMATION_REQUIRED',
  'INGEST_USER_UNRESOLVED',
  'INTERNAL',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** The stage a new one overlaps. The web writes its sentence with it. */
export class OverlappedStageDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ format: 'date' })
  startsOn!: string;

  @ApiProperty({ type: String, format: 'date', nullable: true, description: 'null while it is open.' })
  endsOn!: string | null;
}

/** Body of every error the API raises on purpose. */
export class ApiErrorDto {
  @ApiProperty({ enum: API_ERROR_CODES })
  error!: ApiErrorCode;

  /** English text for logs and developers; never shown to the user as is. */
  @ApiProperty()
  message!: string;

  @ApiPropertyOptional({ type: OverlappedStageDto, description: 'Only with STAGE_OVERLAP.' })
  stage?: OverlappedStageDto;

  @ApiPropertyOptional({ type: [String], description: 'Only with INVALID_PAYLOAD of the scale CSV: the missing headers.' })
  details?: string[];
}

/** An error with a stable code; ApiExceptionFilter turns it into ApiErrorDto. */
export class ApiError extends HttpException {
  constructor(
    readonly code: ApiErrorCode,
    status: HttpStatus,
    message: string,
    readonly stage?: OverlappedStageDto,
    readonly details?: string[],
  ) {
    super(message, status);
  }
}
