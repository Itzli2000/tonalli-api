import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { ApiError } from '../common/api-error';
import type { Env } from '../config/env.validation';

const CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Requests that change data must come from the web app's own origin. SameSite=Lax
 * already stops other sites; this also stops other subdomains of the same site.
 * Ingestion routes are exempt: Health Auto Export is not a browser and sends a token.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly allowed: string;

  constructor(config: ConfigService<Env, true>) {
    this.allowed = config.get('FRONTEND_ORIGIN', { infer: true });
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (!CHANGING_METHODS.has(req.method) || req.path.startsWith('/ingest/')) return true;
    if (req.headers.origin === this.allowed) return true;
    throw new ApiError('FORBIDDEN_ORIGIN', HttpStatus.FORBIDDEN, 'Request origin not allowed');
  }
}
