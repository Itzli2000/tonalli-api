import { Controller, Get, Param, Req } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { ExerciseDto } from './exercise.dto';
import { ExerciseService } from './exercise.service';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('exercises')
export class ExerciseController {
  constructor(private readonly exerciseService: ExerciseService) {}

  @Get(':templateId')
  @ApiOkResponse({ type: ExerciseDto, description: 'The records of an exercise and its sessions of the last 90 days.' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Never done by the user, or not of weight and repetitions (NOT_FOUND).' })
  get(@Req() req: Request & { user: MeDto }, @Param('templateId') templateId: string): Promise<ExerciseDto> {
    return this.exerciseService.exercise(req.user.id, templateId);
  }
}
