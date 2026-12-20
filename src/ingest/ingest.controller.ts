import { Body, Controller, HttpCode, HttpStatus, Logger, Post, UseGuards } from '@nestjs/common';
import { ApiAcceptedResponse, ApiBearerAuth, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator';
import { ApiErrorDto } from '../common/api-error';
import { IngestReceiptDto } from './ingest.dto';
import { IngestTokenGuard } from './ingest-token.guard';

type HealthAutoExportBody = { data?: { metrics?: unknown[]; workouts?: unknown[] } };

const count = (list: unknown): number => (Array.isArray(list) ? list.length : 0);

@ApiTags('ingest')
@ApiBearerAuth()
@Controller('ingest')
export class IngestController {
  private readonly logger = new Logger(IngestController.name);

  // Public for the session guard (Health Auto Export has no cookie); the token guard protects it.
  @Public()
  @UseGuards(IngestTokenGuard)
  @Post('health-auto-export')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiAcceptedResponse({ type: IngestReceiptDto, description: 'Received and counted; nothing is stored yet.' })
  @ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'INVALID_INGEST_TOKEN.' })
  receive(@Body() body: HealthAutoExportBody): IngestReceiptDto {
    const receipt: IngestReceiptDto = {
      received: true,
      metrics: count(body?.data?.metrics),
      workouts: count(body?.data?.workouts),
    };
    // Only counts: health values never go to the logs.
    this.logger.log(`Health Auto Export: ${receipt.metrics} metrics, ${receipt.workouts} workouts`);
    return receipt;
  }
}
