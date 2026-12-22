import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { firstDay } from '../src/reports/first-day';
import { UsersService } from '../src/users/users.service';

// Made-up values. The last complete day is 2026-06-16.
const AS_OF = '2026-06-16';

describe('firstDay', () => {
  let app: INestApplication;
  let db: DataSource;
  let userId: string;
  const create = async (email: string) => (await app.get(UsersService).create(email, 'correct horse battery')).id;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    db = app.get(DataSource);
  });

  beforeEach(async () => {
    await db.query('DELETE FROM users');
    userId = await create('user@example.com');
  });

  afterAll(async () => {
    await app.close();
  });

  const day = (date: string, column: string | null, user = userId) =>
    db.query(
      column === null
        ? 'INSERT INTO daily_summary (user_id, day) VALUES ($1, $2)'
        : `INSERT INTO daily_summary (user_id, day, ${column}) VALUES ($1, $2, 1)`,
      [user, date],
    );
  const first = (screen: 'body' | 'activity' | 'training') => firstDay(db, userId, screen, AS_OF);

  it('is null without any data, for every screen', async () => {
    expect([await first('body'), await first('activity'), await first('training')]).toEqual([null, null, null]);
  });

  it('in body, is the first day with weight or body fat', async () => {
    await day('2026-01-10', 'steps');
    await day('2026-02-10', 'body_fat_pct');
    await day('2026-03-10', 'weight_kg');
    expect(await first('body')).toBe('2026-02-10');
  });

  it.each(['muscle_mass_kg', 'fat_mass_kg', 'visceral_fat'])('in body, counts %s', async (column) => {
    await day('2026-01-10', 'steps');
    await day('2026-02-10', column);
    await day('2026-03-10', 'weight_kg');
    expect(await first('body')).toBe('2026-02-10');
  });

  it.each(['active_kcal', 'total_kcal', 'steps', 'sleep_min'])('in activity, counts %s', async (column) => {
    await day('2026-01-10', 'weight_kg');
    await day('2026-01-11', 'vo2max');
    await day('2026-02-10', column);
    expect(await first('activity')).toBe('2026-02-10');
  });

  it('in training, is the first row of daily_summary, even without values', async () => {
    await day('2026-02-10', null);
    await day('2026-03-10', 'steps');
    expect(await first('training')).toBe('2026-02-10');
  });

  it('never looks after the last complete day, nor at another user', async () => {
    const other = await create('other@example.com');
    await day('2026-01-10', 'weight_kg', other);
    await day('2026-06-17', 'weight_kg');
    expect(await first('body')).toBeNull();
  });
});
