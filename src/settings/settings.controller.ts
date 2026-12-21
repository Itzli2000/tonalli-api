import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Put, Req } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBody,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiError, ApiErrorDto } from '../common/api-error';
import { HevyConnectionsService } from '../hevy/hevy-connections.service';
import { HevySettingsDto, PutHevyKeyDto, PutUserSettingsDto, UserSettingsDto } from './settings.dto';
import { parseSettingsPatch } from './user-settings';
import { UserSettingsRepository } from './user-settings.repository';

type AuthedRequest = Request & { user: MeDto };

@ApiTags('settings')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly hevyConnections: HevyConnectionsService,
    private readonly userSettings: UserSettingsRepository,
  ) {}

  @Get()
  @ApiOkResponse({ type: UserSettingsDto, description: 'The defaults when nothing has been saved.' })
  get(@Req() req: AuthedRequest): Promise<UserSettingsDto> {
    return this.userSettings.get(req.user.id);
  }

  /** Changes only the fields sent and answers all of them. */
  @Put()
  @ApiBody({ type: PutUserSettingsDto })
  @ApiOkResponse({ type: UserSettingsDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'INVALID_PAYLOAD; nothing is saved.' })
  update(@Req() req: AuthedRequest, @Body() body: unknown): Promise<UserSettingsDto> {
    return this.userSettings.update(req.user.id, parseSettingsPatch(body));
  }

  @Get('hevy')
  @ApiOkResponse({ type: HevySettingsDto })
  hevyStatus(@Req() req: AuthedRequest): Promise<HevySettingsDto> {
    return this.hevyConnections.status(req.user.id);
  }

  @Put('hevy')
  @ApiOkResponse({ type: HevySettingsDto, description: 'Hevy accepted the key; it is saved encrypted.' })
  @ApiUnprocessableEntityResponse({ type: ApiErrorDto, description: 'INVALID_HEVY_KEY or INVALID_PAYLOAD.' })
  @ApiBadGatewayResponse({ type: ApiErrorDto, description: 'HEVY_UNAVAILABLE.' })
  saveHevyKey(@Req() req: AuthedRequest, @Body() body: PutHevyKeyDto): Promise<HevySettingsDto> {
    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    if (!apiKey) {
      throw new ApiError('INVALID_PAYLOAD', HttpStatus.UNPROCESSABLE_ENTITY, 'apiKey must be a non-empty string');
    }
    return this.hevyConnections.save(req.user.id, apiKey);
  }

  @Delete('hevy')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'The saved key is deleted.' })
  removeHevyKey(@Req() req: AuthedRequest): Promise<void> {
    return this.hevyConnections.remove(req.user.id);
  }
}
