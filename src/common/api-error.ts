import { HttpException, HttpStatus } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';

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
  'INGEST_USER_UNRESOLVED',
  'INTERNAL',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** Body of every error the API raises on purpose. */
export class ApiErrorDto {
  @ApiProperty({ enum: API_ERROR_CODES })
  error!: ApiErrorCode;

  /** English text for logs and developers; never shown to the user as is. */
  @ApiProperty()
  message!: string;
}

/** An error with a stable code; ApiExceptionFilter turns it into ApiErrorDto. */
export class ApiError extends HttpException {
  constructor(
    readonly code: ApiErrorCode,
    status: HttpStatus,
    message: string,
  ) {
    super(message, status);
  }
}
