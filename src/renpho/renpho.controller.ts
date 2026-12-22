import { Controller, HttpCode, HttpStatus, Post, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { MeDto } from '../auth/dto/me.dto';
import { ApiErrorDto } from '../common/api-error';
import { CsvUploadInterceptor } from './csv-upload.interceptor';
import { RenphoIngestService } from './renpho-ingest.service';
import { RenphoUploadDto } from './renpho.dto';

type AuthedRequest = Request & { user: MeDto };

// Not under /ingest/: that prefix is public, takes a token and skips the Origin check.
@ApiTags('renpho')
@ApiUnauthorizedResponse({ type: ApiErrorDto, description: 'No session (UNAUTHENTICATED).' })
@Controller('renpho')
export class RenphoController {
  constructor(private readonly renpho: RenphoIngestService) {}

  @Post('csv')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CsvUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', required: ['file'], properties: { file: { type: 'string', format: 'binary' } } },
  })
  @ApiOkResponse({ type: RenphoUploadDto })
  @ApiPayloadTooLargeResponse({ type: ApiErrorDto, description: 'PAYLOAD_TOO_LARGE: more than 2 MB.' })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description: 'INVALID_PAYLOAD: not one text file, or headers are missing (in `details`).',
  })
  upload(@Req() req: AuthedRequest, @UploadedFile() file: Express.Multer.File): Promise<RenphoUploadDto> {
    return this.renpho.upload(req.user.id, file.buffer);
  }
}
