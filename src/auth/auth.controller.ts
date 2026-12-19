import { Controller, Get, HttpCode, HttpStatus, Post, Req, Res, UseGuards } from '@nestjs/common';
import {
  ApiBody,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
// Brings express-session's req.session types into this file (ts-node compiles files one by one).
import type {} from 'express-session';
import { ApiErrorDto } from '../common/api-error';
import { LoginDto } from './dto/login.dto';
import { MeDto } from './dto/me.dto';
import { ClientIpThrottlerGuard } from './client-ip-throttler.guard';
import { LocalAuthGuard } from './local-auth.guard';
import { Public } from './public.decorator';

type AuthedRequest = Request & { user?: MeDto };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  @Public()
  // The rate limit runs first, so a blocked client never reaches the password check.
  @UseGuards(ClientIpThrottlerGuard, LocalAuthGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiBody({ type: LoginDto })
  @ApiOkResponse({ type: MeDto, description: 'Signed in; the tonalli.sid cookie is set.' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'INVALID_CREDENTIALS.' })
  @ApiTooManyRequestsResponse({ type: ApiErrorDto, description: 'RATE_LIMITED: more than 5 attempts in a minute.' })
  login(@Req() req: AuthedRequest): MeDto {
    return req.user as MeDto;
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Session row deleted and cookie cleared.' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response): Promise<void> {
    await new Promise<void>((resolve, reject) => req.logout((err) => (err ? reject(err) : resolve())));
    await new Promise<void>((resolve, reject) => req.session.destroy((err) => (err ? reject(err) : resolve())));
    res.clearCookie('tonalli.sid');
  }

  @Get('me')
  @ApiOkResponse({ type: MeDto, description: 'The signed-in user.' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
  me(@Req() req: AuthedRequest): MeDto {
    return req.user as MeDto;
  }
}
