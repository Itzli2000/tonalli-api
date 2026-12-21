import { Controller, Get, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { TrainingDto } from './training.dto';
import { TrainingService } from './training.service';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('training')
export class TrainingController {
  constructor(private readonly trainingService: TrainingService) {}

  @Get()
  @ApiOkResponse({ type: TrainingDto, description: 'The two cards of Entrenos and the state of Hevy. Without data, 200 with nulls.' })
  get(@Req() req: Request & { user: MeDto }): Promise<TrainingDto> {
    return this.trainingService.training(req.user.id);
  }
}
