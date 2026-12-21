import { Controller, Get, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { ActivityDto } from './activity.dto';
import { ActivityService } from './activity.service';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('activity')
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @Get()
  @ApiOkResponse({ type: ActivityDto, description: 'What Actividad shows. Without data, 200 with nulls.' })
  get(@Req() req: Request & { user: MeDto }): Promise<ActivityDto> {
    return this.activityService.activity(req.user.id);
  }
}
