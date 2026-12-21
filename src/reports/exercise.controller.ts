import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { ExerciseDto } from './exercise.dto';
import { ExerciseService } from './exercise.service';
import { parsePeriodQuery } from './period-query';
import { ApiPeriodQuery } from './period.dto';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('exercises')
export class ExerciseController {
  constructor(private readonly exerciseService: ExerciseService) {}

  @Get(':templateId')
  @ApiPeriodQuery({ compare: false })
  @ApiOkResponse({ type: ExerciseDto, description: 'The records of an exercise, of the whole history, and its sessions of the period.' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Never done by the user, or not of weight and repetitions (NOT_FOUND).' })
  get(
    @Req() req: Request & { user: MeDto },
    @Param('templateId') templateId: string,
    @Query() query: Record<string, unknown>,
  ): Promise<ExerciseDto> {
    return this.exerciseService.exercise(req.user.id, templateId, parsePeriodQuery(query));
  }
}
