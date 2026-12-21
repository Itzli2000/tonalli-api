import { Controller, Get, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { HomeDto } from './home.dto';
import { HomeService } from './home.service';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('home')
export class HomeController {
  constructor(private readonly homeService: HomeService) {}

  @Get()
  @ApiOkResponse({ type: HomeDto, description: 'What Inicio shows. Without data, 200 with nulls.' })
  get(@Req() req: Request & { user: MeDto }): Promise<HomeDto> {
    return this.homeService.home(req.user.id);
  }
}
