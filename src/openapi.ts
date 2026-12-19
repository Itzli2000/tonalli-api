import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

/** Builds the API's OpenAPI document from the controllers' decorators. */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Tonalli API')
    .setDescription('Personal health API: Apple Health, Hevy and Renpho data.')
    .setVersion('0.1.0')
    .build();
  return SwaggerModule.createDocument(app, config);
}
