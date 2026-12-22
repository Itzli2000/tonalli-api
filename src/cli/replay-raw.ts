import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { describeReplay, readReplayOptions } from '../replay/raw-replay-text';
import { RawReplayModule } from '../replay/raw-replay.module';
import { RawReplayService } from '../replay/raw-replay.service';

// Usage: pnpm raw:replay --all [--dry-run]   (production: npm run raw:replay:prod -- --all [--dry-run])
// Cleans every stored raw row again and rebuilds daily_summary, for every user. Safe to repeat.
// When to use it and how to check it: docs/runbooks/raw-replay.md

async function main(): Promise<void> {
  const options = readReplayOptions(process.argv.slice(2));
  if (!options) throw new Error('Usage: raw:replay --all [--dry-run]');
  const app = await NestFactory.createApplicationContext(RawReplayModule, { logger: ['error'] });
  try {
    const users: { id: string }[] = await app.get(DataSource).query('SELECT id FROM users');
    for (const { id } of users) {
      const result = await app.get(RawReplayService).run(id, options);
      for (const line of describeReplay(result, options)) console.log(line);
    }
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
