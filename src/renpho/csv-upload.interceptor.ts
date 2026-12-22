import { CallHandler, ExecutionContext, HttpStatus, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request, Response } from 'express';
import multer from 'multer';
import type { Observable } from 'rxjs';
import { ApiError } from '../common/api-error';

export const CSV_MAX_BYTES = 2 * 1024 * 1024;

// The limits are enforced while the request streams in: nothing over them is ever held in memory.
const readFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CSV_MAX_BYTES, files: 1, fields: 0 },
}).single('file');

const badUpload = () =>
  new ApiError('INVALID_PAYLOAD', HttpStatus.UNPROCESSABLE_ENTITY, 'Send one file, in the `file` field, as multipart/form-data');

/**
 * Reads the one file of an upload into `req.file`. It runs multer itself because the errors of
 * Nest's FileInterceptor do not have the API's shape. Guards run first: a request without a
 * session or from another origin is rejected before its body is read.
 */
@Injectable()
export class CsvUploadInterceptor implements NestInterceptor {
  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    await new Promise<void>((resolve, reject) => {
      // Every error here comes from what the client sent: memory storage has none of its own.
      readFile(req, res, (error?: unknown) => {
        if (!error) return resolve();
        const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
        reject(tooLarge ? new ApiError('PAYLOAD_TOO_LARGE', HttpStatus.PAYLOAD_TOO_LARGE, 'The file is too large') : badUpload());
      });
    });
    if (!req.file) throw badUpload();
    return next.handle();
  }
}
