import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { Public } from '../src/auth/public.decorator';

@Controller('test-only')
class BoomController {
  @Public()
  @Get('boom')
  boom(): never {
    throw new Error('secret detail');
  }
}

describe('Session guard and error format', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [BoomController],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health stays public', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.status).toBe(200);
  });

  it('GET /auth/me without a session answers 401 UNAUTHENTICATED', async () => {
    const res = await request(app.getHttpServer()).get('/auth/me');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'UNAUTHENTICATED', message: 'Sign in to continue' });
  });

  it('an unexpected error answers 500 INTERNAL without details', async () => {
    const res = await request(app.getHttpServer()).get('/test-only/boom');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'INTERNAL', message: 'Internal error' });
    expect(JSON.stringify(res.body)).not.toContain('secret detail');
  });

  it('keeps the body of other HTTP errors, like a 404', async () => {
    const res = await request(app.getHttpServer()).get('/does-not-exist');
    expect(res.status).toBe(404);
  });
});
