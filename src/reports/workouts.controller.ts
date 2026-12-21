import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { WorkoutDetailDto, WorkoutPageDto } from './workouts.dto';
import { WorkoutsService } from './workouts.service';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('workouts')
export class WorkoutsController {
  constructor(private readonly workouts: WorkoutsService) {}

  @Get()
  @ApiQuery({ name: 'after', required: false, schema: { type: 'string', format: 'uuid' }, description: 'The last row received.' })
  @ApiOkResponse({ type: WorkoutPageDto, description: 'The list of Entrenos. Without workouts, an empty one.' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: '`after` is not a workout of the user (NOT_FOUND).' })
  list(@Req() req: Request & { user: MeDto }, @Query('after') after?: string): Promise<WorkoutPageDto> {
    return this.workouts.list(req.user.id, after);
  }

  @Get(':id')
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({ type: WorkoutDetailDto, description: 'One session with its exercises, in order.' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Not a workout of the list of the user (NOT_FOUND).' })
  detail(@Req() req: Request & { user: MeDto }, @Param('id') id: string): Promise<WorkoutDetailDto> {
    return this.workouts.detail(req.user.id, id);
  }
}
