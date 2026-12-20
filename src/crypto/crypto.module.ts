import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.validation';
import { SecretBox } from './secret-box';

@Global()
@Module({
  providers: [
    {
      provide: SecretBox,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const key: string = config.get('ENCRYPTION_KEY', { infer: true });
        return new SecretBox(Buffer.from(key, 'base64'));
      },
    },
  ],
  exports: [SecretBox],
})
export class CryptoModule {}
