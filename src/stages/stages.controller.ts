import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import {
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { parseNewStage } from './stage';
import { PostStageDto, StageDto, StagesDto } from './stages.dto';
import { StagesRepository } from './stages.repository';

type AuthedRequest = Request & { user: MeDto };

@ApiTags('stages')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('stages')
export class StagesController {
  constructor(private readonly stages: StagesRepository) {}

  @Get()
  @ApiOkResponse({ type: StagesDto, description: 'Without stages, an empty list.' })
  async list(@Req() req: AuthedRequest): Promise<StagesDto> {
    return { stages: await this.stages.list(req.user.id) };
  }

  @Post()
  @ApiBody({ type: PostStageDto })
  @ApiCreatedResponse({ type: StageDto })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'STAGE_OVERLAP, with the earliest `stage` it overlaps; nothing is saved.' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'INVALID_PAYLOAD; nothing is saved.' })
  create(@Req() req: AuthedRequest, @Body() body: unknown): Promise<StageDto> {
    return this.stages.create(req.user.id, parseNewStage(body));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiNoContentResponse({ description: 'The stage is deleted.' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Not a stage of the user (NOT_FOUND).' })
  remove(@Req() req: AuthedRequest, @Param('id') id: string): Promise<void> {
    return this.stages.remove(req.user.id, id);
  }
}
