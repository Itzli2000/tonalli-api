import type { Repository } from 'typeorm';
import { User } from './user.entity';
import { UsersService } from './users.service';

function serviceWithFakeRepo() {
  const saved: User[] = [];
  const repo = {
    create: (data: Partial<User>) => Object.assign(new User(), data),
    save: async (user: User) => {
      saved.push(user);
      return user;
    },
  } as unknown as Repository<User>;
  return { service: new UsersService(repo), saved };
}

describe('UsersService', () => {
  it('rejects a password shorter than 12 characters', async () => {
    const { service } = serviceWithFakeRepo();
    await expect(service.create('user@example.com', 'short-pass1')).rejects.toThrow(
      'Password must be at least 12 characters',
    );
  });

  it('stores an argon2id hash, never the password', async () => {
    const { service, saved } = serviceWithFakeRepo();
    const password = 'correct horse battery';
    await service.create('user@example.com', password);
    expect(saved[0].passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(saved[0].passwordHash).not.toBe(password);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const { service, saved } = serviceWithFakeRepo();
    await service.create('user@example.com', 'correct horse battery');
    await expect(service.verifyPassword(saved[0], 'correct horse battery')).resolves.toBe(true);
    await expect(service.verifyPassword(saved[0], 'wrong horse battery')).resolves.toBe(false);
  });

  it('returns false for an unknown user without skipping the hash work', async () => {
    const { service } = serviceWithFakeRepo();
    const started = Date.now();
    await expect(service.verifyPassword(null, 'whatever password')).resolves.toBe(false);
    expect(Date.now() - started).toBeGreaterThan(5);
  });
});
