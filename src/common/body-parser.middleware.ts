import { HttpStatus } from '@nestjs/common';
import { json, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { ApiError } from './api-error';

/**
 * JSON body parser with a size limit whose errors already use the API's format.
 * Applied as AppModule middleware (Nest's own parser is off in main.ts) so each
 * route group gets its own limit.
 */
function jsonParser(limit: string): RequestHandler {
  const parse = json({ limit });
  return (req: Request, res: Response, next: NextFunction) =>
    parse(req, res, (err?: { type?: string }) => {
      if (err?.type === 'entity.too.large') {
        return next(new ApiError('PAYLOAD_TOO_LARGE', HttpStatus.PAYLOAD_TOO_LARGE, 'Request body is too large'));
      }
      if (err?.type === 'entity.parse.failed') {
        return next(
          new ApiError('INVALID_PAYLOAD', HttpStatus.UNPROCESSABLE_ENTITY, 'Request body is not valid JSON'),
        );
      }
      next(err);
    });
}

/** 5 MB for Health Auto Export; 100 KB for everything else. */
export const ingestJsonParser = jsonParser('5mb');
export const defaultJsonParser = jsonParser('100kb');
