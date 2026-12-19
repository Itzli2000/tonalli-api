import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { Public } from '../auth/public.decorator';
import { HealthDownDto, HealthOkDto } from './health.dto';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Public()
  @Get()
  @ApiOkResponse({ type: HealthOkDto, description: 'The API and the database answer.' })
  @ApiServiceUnavailableResponse({ type: HealthDownDto, description: 'The database does not answer.' })
  async check(): Promise<HealthOkDto> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      const body: HealthDownDto = { status: 'error', db: 'down' };
      throw new ServiceUnavailableException(body);
    }
    return { status: 'ok', db: 'up' };
  }
}
