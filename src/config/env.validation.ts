import 'reflect-metadata';
import { plainToInstance, Type } from 'class-transformer';
import { IsInt, IsString, IsUrl, Matches, Max, Min, MinLength, validateSync } from 'class-validator';

/** Environment variables the API needs to start. */
export interface Env {
  /** Postgres connection string, e.g. `postgres://user:pass@host:5432/db`. */
  DATABASE_URL: string;
  /** HTTP port; Railway sets it, locally it is 3000. */
  PORT: number;
  /** Origin of the web app, the only one CORS will accept. */
  FRONTEND_ORIGIN: string;
  /** Signs the session cookie. At least 32 random characters, only in Railway's variables. */
  SESSION_SECRET: string;
  /** SHA-256 (hex) of the token Health Auto Export sends; the token itself never reaches the server. */
  HAE_TOKEN_SHA256: string;
  /** Encrypts secrets stored in the database (ADR-0006): 32 random bytes in base64, from `openssl rand -base64 32`. */
  ENCRYPTION_KEY: string;
}

class EnvSchema implements Env {
  @IsUrl({ protocols: ['postgres', 'postgresql'], require_tld: false, require_protocol: true })
  DATABASE_URL!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT: number = 3000;

  @IsUrl({ protocols: ['http', 'https'], require_tld: false, require_protocol: true })
  FRONTEND_ORIGIN!: string;

  @IsString()
  @MinLength(32)
  SESSION_SECRET!: string;

  @Matches(/^[a-f0-9]{64}$/, { message: 'HAE_TOKEN_SHA256 must be 64 lowercase hex characters' })
  HAE_TOKEN_SHA256!: string;

  // 32 bytes in base64 are always 43 characters plus one '='.
  @Matches(/^[A-Za-z0-9+/]{43}=$/, {
    message: 'ENCRYPTION_KEY must be 32 bytes in base64 (openssl rand -base64 32)',
  })
  ENCRYPTION_KEY!: string;
}

export function validateEnv(config: Record<string, unknown>): Env {
  const env = plainToInstance(EnvSchema, config, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });
  const errors = validateSync(env);
  if (errors.length > 0) {
    const detail = errors
      .map((e) => `${e.property} (${Object.values(e.constraints ?? {}).join(', ')})`)
      .join('; ');
    throw new Error(`Invalid configuration: ${detail}`);
  }
  return {
    DATABASE_URL: env.DATABASE_URL,
    PORT: env.PORT,
    FRONTEND_ORIGIN: env.FRONTEND_ORIGIN,
    SESSION_SECRET: env.SESSION_SECRET,
    HAE_TOKEN_SHA256: env.HAE_TOKEN_SHA256,
    ENCRYPTION_KEY: env.ENCRYPTION_KEY,
  };
}
