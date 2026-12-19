import { Controller, Get, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiErrorDto } from '../common/api-error';
import { MeDto } from './dto/me.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  @Get('me')
  @ApiOkResponse({ type: MeDto, description: 'The signed-in user.' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
  me(@Req() req: Request & { user?: MeDto }): MeDto {
    // The session guard only lets signed-in requests through; Task 3 fills req.user.
    return req.user as MeDto;
  }
}
