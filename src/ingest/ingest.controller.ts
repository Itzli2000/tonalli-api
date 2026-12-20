import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { ApiErrorDto } from '../common/api-error';
import { haeKind, mapHaeBody } from '../health-data/hae-mapper';
import { HealthIngestService } from '../health-data/health-ingest.service';
import { HistoryBatchDto } from '../health-data/history-batch.dto';
import { mapHistoryBatch } from '../health-data/history-mapper';
import { IngestReceiptDto } from './ingest.dto';
import { IngestTokenGuard } from './ingest-token.guard';

@ApiTags('ingest')
@ApiBearerAuth()
@Controller('ingest')
export class IngestController {
  constructor(private readonly ingest: HealthIngestService) {}

  // Public for the session guard (Health Auto Export has no cookie); the token guard protects it.
  @Public()
  @UseGuards(IngestTokenGuard)
  @Post('health-auto-export')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: IngestReceiptDto, description: 'Stored, or already had it.' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'INVALID_INGEST_TOKEN.' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'INVALID_PAYLOAD: kept raw with its error.' })
  @ApiInternalServerErrorResponse({ type: ApiErrorDto, description: 'INGEST_USER_UNRESOLVED: not exactly one user.' })
  receive(@Body() body: unknown): Promise<IngestReceiptDto> {
    return this.ingest.ingest('health_auto_export', haeKind(body), body, mapHaeBody);
  }

  /** One month of history from the local import script (ADR-0005), with the same token. */
  @Public()
  @UseGuards(IngestTokenGuard)
  @Post('health-history')
  @HttpCode(HttpStatus.OK)
  @ApiBody({ type: HistoryBatchDto })
  @ApiOkResponse({ type: IngestReceiptDto, description: 'Stored, or already had it.' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'INVALID_INGEST_TOKEN.' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'INVALID_PAYLOAD: kept raw with its error.' })
  @ApiInternalServerErrorResponse({ type: ApiErrorDto, description: 'INGEST_USER_UNRESOLVED: not exactly one user.' })
  receiveHistory(@Body() body: unknown): Promise<IngestReceiptDto> {
    return this.ingest.ingest('health_history', 'day_batch', body, mapHistoryBatch);
  }
}
