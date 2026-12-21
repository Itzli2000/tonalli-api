import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { BodyDto } from './body.dto';
import { BodyService } from './body.service';
import { parsePeriodQuery } from './period-query';
import { ApiPeriodQuery } from './period.dto';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('body')
export class BodyController {
  constructor(private readonly bodyService: BodyService) {}

  @Get()
  @ApiPeriodQuery({ compare: true })
  @ApiOkResponse({ type: BodyDto, description: 'What Cuerpo shows. Without data, 200 with nulls.' })
  get(@Req() req: Request & { user: MeDto }, @Query() query: Record<string, unknown>): Promise<BodyDto> {
    return this.bodyService.body(req.user.id, parsePeriodQuery(query, { compare: true }));
  }
}
