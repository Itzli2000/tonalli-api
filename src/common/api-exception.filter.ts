import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import type { Response } from 'express';
import { ApiError, type ApiErrorDto } from './api-error';

/**
 * ApiError → { error, message }, and `stage` or `details` if it has them, with its status. Other HttpExceptions keep their
 * own body (the 503 of /health, Nest's 404). Anything else is a bug: logged with
 * its details, answered as a 500 that reveals nothing.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof ApiError) {
      const { code: error, message, stage, details } = exception;
      const body: ApiErrorDto = { error, message, stage, details };
      res.status(exception.getStatus()).json(body);
      return;
    }
    if (exception instanceof ThrottlerException) {
      const body: ApiErrorDto = { error: 'RATE_LIMITED', message: 'Too many attempts, try again in a minute' };
      res.status(HttpStatus.TOO_MANY_REQUESTS).json(body);
      return;
    }
    if (exception instanceof HttpException) {
      res.status(exception.getStatus()).json(exception.getResponse());
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    const body: ApiErrorDto = { error: 'INTERNAL', message: 'Internal error' };
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }
}
