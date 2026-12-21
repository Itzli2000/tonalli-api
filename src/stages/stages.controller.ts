import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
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
import { parseNewStage, parseStagePatch } from './stage';
import { PatchStageDto, PostStageDto, StageDto, StagesDto } from './stages.dto';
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
  @ApiNotFoundResponse({ type: ApiErrorDto, description: '`closeStageId` is not a stage of the user (NOT_FOUND); nothing is saved.' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'STAGE_OVERLAP, with the earliest `stage` it overlaps; nothing is saved.' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'INVALID_PAYLOAD; nothing is saved.' })
  create(@Req() req: AuthedRequest, @Body() body: unknown): Promise<StageDto> {
    const { closeStageId, ...stage } = parseNewStage(body);
    return this.stages.create(req.user.id, stage, closeStageId);
  }

  /** Changes only the fields sent; null clears endsOn or note. */
  @Patch(':id')
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ type: PatchStageDto })
  @ApiOkResponse({ type: StageDto })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Not a stage of the user (NOT_FOUND).' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'STAGE_OVERLAP, with the earliest `stage` it overlaps; nothing changes.' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'INVALID_PAYLOAD; nothing changes.' })
  update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() body: unknown): Promise<StageDto> {
    return this.stages.update(req.user.id, id, parseStagePatch(body));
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
