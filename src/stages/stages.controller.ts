import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Req } from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { StagesDto } from './stages.dto';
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

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiNoContentResponse({ description: 'The stage is deleted.' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'Not a stage of the user (NOT_FOUND).' })
  remove(@Req() req: AuthedRequest, @Param('id') id: string): Promise<void> {
    return this.stages.remove(req.user.id, id);
  }
}
