import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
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
}
