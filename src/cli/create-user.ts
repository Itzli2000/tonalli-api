import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createInterface } from 'node:readline';
import { AppModule } from '../app.module';
import { UsersService } from '../users/users.service';

// Usage: pnpm user:create --email <email>   (production: npm run user:create:prod -- --email <email>)
// The password is typed in the terminal, twice, and never shown or passed as an argument.

function readEmail(argv: string[]): string {
  const index = argv.indexOf('--email');
  const email = index >= 0 ? argv[index + 1] : undefined;
  if (!email) throw new Error('Usage: user:create --email <email>');
  return email;
}

/** Asks questions on one readline interface, hiding what the user types. */
function hiddenPrompt() {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const output = rl as unknown as { _writeToOutput: (text: string) => void };
  let question = '';
  // Print only the question itself; every keystroke after it stays hidden.
  output._writeToOutput = (text: string) => {
    if (text === question) process.stdout.write(text);
  };
  return {
    ask(text: string): Promise<string> {
      question = text;
      return new Promise((resolve) =>
        rl.question(text, (answer) => {
          process.stdout.write('\n');
          resolve(answer);
        }),
      );
    },
    close: () => rl.close(),
  };
}

async function main(): Promise<void> {
  const email = readEmail(process.argv);
  const prompt = hiddenPrompt();
  const password = await prompt.ask('Password: ');
  const repeated = await prompt.ask('Repeat password: ');
  prompt.close();
  if (password !== repeated) throw new Error('Passwords do not match');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const user = await app.get(UsersService).create(email, password);
    console.log(`User created: ${user.email} (${user.id})`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message.includes('duplicate key') ? 'A user with that email already exists' : message);
  process.exitCode = 1;
});
