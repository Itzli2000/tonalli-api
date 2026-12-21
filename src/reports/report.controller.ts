import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { parsePeriodQuery } from './period-query';
import { ApiPeriodQuery } from './period.dto';
import { ReportDto } from './report.dto';
import { ReportService } from './report.service';

@ApiTags('reports')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('report')
export class ReportController {
  constructor(private readonly reportService: ReportService) {}

  /** The report always compares, so it does not take compare. */
  @Get()
  @ApiPeriodQuery({ compare: false })
  @ApiOkResponse({ type: ReportDto, description: 'The 10 metrics, before and now. Without data, 200 with no_data_to_compare.' })
  get(@Req() req: Request & { user: MeDto }, @Query() query: Record<string, unknown>): Promise<ReportDto> {
    return this.reportService.byPeriod(req.user.id, parsePeriodQuery(query));
  }
}
