import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { TrainingDto } from './training.dto';
import { TrainingService } from './training.service';
import { parsePeriodQuery } from './period-query';
import { ApiPeriodQuery } from './period.dto';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('training')
export class TrainingController {
  constructor(private readonly trainingService: TrainingService) {}

  @Get()
  @ApiPeriodQuery({ compare: true })
  @ApiOkResponse({ type: TrainingDto, description: 'The two cards of Entrenos and the state of Hevy. Without data, 200 with nulls.' })
  get(@Req() req: Request & { user: MeDto }, @Query() query: Record<string, unknown>): Promise<TrainingDto> {
    return this.trainingService.training(req.user.id, parsePeriodQuery(query, { compare: true }));
  }
}
