import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ApiError } from '../common/api-error';
import { IS_PUBLIC } from './public.decorator';

/** Global guard: every route needs a signed-in session unless it is @Public(). */
@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    // Passport adds isAuthenticated() once sessions exist (Task 3); until then, nobody is signed in.
    const req = context.switchToHttp().getRequest<Request & { isAuthenticated?: () => boolean }>();
    if (req.isAuthenticated?.()) return true;
    throw new ApiError('UNAUTHENTICATED', HttpStatus.UNAUTHORIZED, 'Sign in to continue');
  }
}
