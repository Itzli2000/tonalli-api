import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { ApiError } from '../common/api-error';
import type { Env } from '../config/env.validation';

/**
 * Accepts `Authorization: Bearer <token>` when SHA-256(token) equals HAE_TOKEN_SHA256.
 * Both sides are 32-byte digests, so timingSafeEqual never sees buffers of different
 * length (it throws on those) and the comparison takes the same time for any token.
 */
@Injectable()
export class IngestTokenGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService<Env, true>) {
    const expectedHex: string = config.get('HAE_TOKEN_SHA256', { infer: true });
    this.expected = Buffer.from(expectedHex, 'hex');
  }

  canActivate(context: ExecutionContext): boolean {
    const header = context.switchToHttp().getRequest<Request>().headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
    const received = createHash('sha256').update(token).digest();
    if (token && timingSafeEqual(received, this.expected)) return true;
    throw new ApiError('INVALID_INGEST_TOKEN', HttpStatus.UNAUTHORIZED, 'Missing or invalid ingestion token');
  }
}
