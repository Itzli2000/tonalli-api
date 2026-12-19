import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';
import { validateEnv } from '../config/env.validation';
import { typeOrmOptions } from './typeorm-options';

// Lo usa el CLI de TypeORM (migraciones), que corre fuera de Nest.
if (existsSync('.env')) process.loadEnvFile('.env');

export const AppDataSource = new DataSource(typeOrmOptions(validateEnv(process.env).DATABASE_URL));
