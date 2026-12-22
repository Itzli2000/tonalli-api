import { Controller, HttpCode, HttpStatus, INestApplication, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { ApiError } from '../src/common/api-error';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { CsvUploadInterceptor } from '../src/renpho/csv-upload.interceptor';

const MAX_BYTES = 2 * 1024 * 1024;

/** A throwaway route: the interceptor and the error shape are tested without the database. */
@Controller('probe')
class ProbeController {
  @Post('upload')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(CsvUploadInterceptor)
  upload(@UploadedFile() file: Express.Multer.File): { bytes: number } {
    return { bytes: file.buffer.length };
  }

  @Post('details')
  details(): never {
    throw new ApiError('INVALID_PAYLOAD', HttpStatus.UNPROCESSABLE_ENTITY, 'Missing headers', undefined, ['Fecha']);
  }
}

describe('CSV upload interceptor', () => {
  let app: INestApplication;
  const upload = () => request(app.getHttpServer()).post('/probe/upload');
  const file = (bytes: number) => Buffer.alloc(bytes, 'a');
  const invalid = { error: 'INVALID_PAYLOAD', message: expect.any(String) };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
      providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('hands the file over in memory, up to 2 MB', async () => {
    const res = await upload().attach('file', file(MAX_BYTES), 'a.csv');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bytes: MAX_BYTES });
  });

  it('one byte more is 413 in the API error shape', async () => {
    const res = await upload().attach('file', file(MAX_BYTES + 1), 'a.csv');
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'PAYLOAD_TOO_LARGE', message: expect.any(String) });
  });

  it.each([
    ['no file', () => upload()],
    ['a body that is not multipart', () => upload().send({ file: 'Fecha' })],
    ['a text field instead of a file', () => upload().field('file', 'Fecha')],
    ['a text field next to the file', () => upload().field('note', 'x').attach('file', file(10), 'a.csv')],
    ['two files', () => upload().attach('file', file(10), 'a.csv').attach('file', file(10), 'b.csv')],
    ['another field name', () => upload().attach('csv', file(10), 'a.csv')],
    ['multipart without a boundary', () => upload().set('Content-Type', 'multipart/form-data').send('x')],
    [
      'a body cut in half',
      () =>
        upload()
          .set('Content-Type', 'multipart/form-data; boundary=cut')
          .send('--cut\r\nContent-Disposition: form-data; name="file"; filename="a.csv"\r\n\r\nFecha'),
    ],
  ])('%s is 422', async (_, send) => {
    const res = await send();
    expect(res.status).toBe(422);
    expect(res.body).toEqual(invalid);
  });

  it('an error with details sends them', async () => {
    const res = await request(app.getHttpServer()).post('/probe/details');
    expect(res.body).toEqual({ error: 'INVALID_PAYLOAD', message: 'Missing headers', details: ['Fecha'] });
  });
});
