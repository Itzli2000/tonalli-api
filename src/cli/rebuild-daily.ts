import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';
import { DailyRepository } from '../daily/daily.repository';

// Usage: pnpm daily:rebuild --all   (production: npm run daily:rebuild:prod -- --all)
// Rebuilds daily_summary for every user, from the first day with data to yesterday. Safe to repeat.

async function main(): Promise<void> {
  if (!process.argv.includes('--all')) throw new Error('Usage: daily:rebuild --all');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const users: { id: string }[] = await app.get(DataSource).query('SELECT id FROM users');
    for (const { id } of users) console.log(`${await app.get(DailyRepository).rebuildAll(id)} days rebuilt`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
