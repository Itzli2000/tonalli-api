import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { CONFIRMATION_TEXT, parseConfirmation } from './confirmation';
import { DataDeletionService } from './data-deletion.service';
import { DataSummaryDto } from './data-summary.dto';
import { DataSummaryService } from './data-summary.service';

type AuthedRequest = Request & { user: MeDto };

@ApiTags('data')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('data')
export class DataController {
  constructor(
    private readonly deletion: DataDeletionService,
    private readonly dataSummary: DataSummaryService,
  ) {}

  @Get()
  @ApiOkResponse({ type: DataSummaryDto, description: 'What is stored of each source.' })
  summary(@Req() req: AuthedRequest): Promise<DataSummaryDto> {
    return this.dataSummary.summary(req.user.id);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBody({
    schema: {
      type: 'object',
      required: ['confirm'],
      additionalProperties: false,
      properties: { confirm: { type: 'string', enum: [CONFIRMATION_TEXT] } },
    },
  })
  @ApiNoContentResponse({ description: 'All the health data of the user is deleted.' })
  @ApiBadRequestResponse({ type: ApiErrorDto, description: 'CONFIRMATION_REQUIRED; nothing is deleted.' })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'SYNC_IN_PROGRESS: a Hevy sync is running; nothing is deleted.' })
  delete(@Req() req: AuthedRequest, @Body() body: unknown): Promise<void> {
    parseConfirmation(body);
    return this.deletion.deleteAll(req.user.id);
  }
}
