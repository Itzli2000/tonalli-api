import { existsSync } from 'node:fs';
import { DataSource } from 'typeorm';
import { validateEnv } from '../config/env.validation';
import { typeOrmOptions } from './typeorm-options';

// Used by the TypeORM CLI (migrations), which runs outside Nest.
if (existsSync('.env')) process.loadEnvFile('.env');

export const AppDataSource = new DataSource(typeOrmOptions(validateEnv(process.env).DATABASE_URL));
