import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { UsersService } from '../src/users/users.service';

describe('UsersService against Postgres', () => {
  let users: UsersService;
  let dataSource: DataSource;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    users = app.get(UsersService);
    dataSource = app.get(DataSource);
    close = () => app.close();
  });

  beforeEach(async () => {
    await dataSource.query('DELETE FROM users');
  });

  afterAll(async () => {
    await close();
  });

  it('finds a user by email ignoring case', async () => {
    await users.create('User@Example.com', 'correct horse battery');
    const found = await users.findByEmail('user@example.com');
    expect(found?.email).toBe('User@Example.com');
  });

  it('rejects a second user with the same email', async () => {
    await users.create('user@example.com', 'correct horse battery');
    await expect(users.create('USER@example.com', 'another long password')).rejects.toThrow();
  });
});
