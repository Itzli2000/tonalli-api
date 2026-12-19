import { join } from 'node:path';
import type { DataSourceOptions } from 'typeorm';

export function typeOrmOptions(url: string): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    synchronize: false,
    migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
  };
}
