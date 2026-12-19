import 'reflect-metadata';
import { plainToInstance, Type } from 'class-transformer';
import { IsInt, IsUrl, Max, Min, validateSync } from 'class-validator';

/** Variables de entorno que la API necesita para arrancar. */
export interface Env {
  /** Conexión a Postgres, p. ej. `postgres://user:pass@host:5432/db`. */
  DATABASE_URL: string;
  /** Puerto HTTP; Railway lo define, en local es 3000. */
  PORT: number;
  /** Origen de la web, el único que CORS aceptará. */
  FRONTEND_ORIGIN: string;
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
    throw new Error(`Configuración inválida: ${detail}`);
  }
  return { DATABASE_URL: env.DATABASE_URL, PORT: env.PORT, FRONTEND_ORIGIN: env.FRONTEND_ORIGIN };
}
