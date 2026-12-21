import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { ActivityDto } from './activity.dto';
import { ActivityService } from './activity.service';
import { parsePeriodQuery } from './period-query';
import { ApiPeriodQuery } from './period.dto';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('activity')
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @Get()
  @ApiPeriodQuery({ compare: true })
  @ApiOkResponse({ type: ActivityDto, description: 'What Actividad shows. Without data, 200 with nulls.' })
  get(@Req() req: Request & { user: MeDto }, @Query() query: Record<string, unknown>): Promise<ActivityDto> {
    return this.activityService.activity(req.user.id, parsePeriodQuery(query, { compare: true }));
  }
}
