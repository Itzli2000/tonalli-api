import { Controller, Get, HttpStatus, Query, Req } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiQuery, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiError, ApiErrorDto } from '../common/api-error';
import { parsePeriodQuery } from './period-query';
import { ApiPeriodQuery } from './period.dto';
import { ReportDto } from './report.dto';
import { FIRST_WEEK, ReportService } from './report.service';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('report')
export class ReportController {
  constructor(private readonly reportService: ReportService) {}

  /** A period, or two stages. The report always compares, so it does not take compare. */
  @Get()
  @ApiPeriodQuery({ compare: false })
  @ApiQuery({ name: 'stage', required: false, schema: { type: 'string', format: 'uuid' }, description: 'Ahora. Only with against, and without period.' })
  @ApiQuery({ name: 'against', required: false, schema: { type: 'string' }, description: `Antes: the id of another stage, or ${FIRST_WEEK}.` })
  @ApiOkResponse({ type: ReportDto, description: 'The 13 metrics, before and now. Without data, 200 with no_data_to_compare.' })
  @ApiNotFoundResponse({ type: ApiErrorDto, description: 'stage or against is not a stage of the user (NOT_FOUND).' })
  get(@Req() req: Request & { user: MeDto }, @Query() query: Record<string, unknown>): Promise<ReportDto> {
    const stages = parseStagesQuery(query);
    if (stages) return this.reportService.byStages(req.user.id, stages.stage, stages.against);
    return this.reportService.byPeriod(req.user.id, parsePeriodQuery(query));
  }
}

/** null when the query asks for a period. Two stages: both parameters, once each, different, and nothing else. */
function parseStagesQuery(query: Record<string, unknown>): { stage: string; against: string } | null {
  const { stage, against, ...rest } = query;
  if (stage === undefined && against === undefined) return null;
  if (typeof stage !== 'string' || typeof against !== 'string') throw invalidPeriod('stage and against go together, once each');
  if (Object.keys(rest).length > 0) throw invalidPeriod('stage and against do not go with other parameters');
  if (stage === against) throw invalidPeriod('stage and against must be two different stages');
  return { stage, against };
}

function invalidPeriod(message: string): ApiError {
  return new ApiError('INVALID_PERIOD', HttpStatus.BAD_REQUEST, message);
}
