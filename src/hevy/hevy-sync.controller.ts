import { Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiConflictResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { HevySyncResult, HevySyncService } from './hevy-sync.service';

export class HevySyncResultDto implements HevySyncResult {
  @ApiProperty({ enum: ['backfill', 'events'], description: 'backfill the first time, events afterwards.' })
  mode!: 'backfill' | 'events';

  @ApiProperty()
  workoutsUpserted!: number;

  @ApiProperty()
  workoutsDeleted!: number;

  @ApiProperty({ description: 'Hevy pages read.' })
  pages!: number;
}

@ApiTags('sync')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('sync')
export class HevySyncController {
  constructor(private readonly sync: HevySyncService) {}

  /** Runs a sync now, as the hourly cron does. */
  @Post('hevy')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: HevySyncResultDto })
  @ApiConflictResponse({ type: ApiErrorDto, description: 'SYNC_IN_PROGRESS or HEVY_NOT_CONFIGURED.' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'INVALID_HEVY_KEY.' })
  @ApiBadGatewayResponse({ type: ApiErrorDto, description: 'HEVY_UNAVAILABLE (also when Hevy rate-limits).' })
  run(@Req() req: Request & { user: MeDto }): Promise<HevySyncResultDto> {
    return this.sync.run(req.user.id);
  }
}
