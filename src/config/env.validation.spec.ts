import { validateEnv } from './env.validation';

const valid = {
  DATABASE_URL: 'postgres://user:pass@localhost:5433/db',
  FRONTEND_ORIGIN: 'http://localhost:5173',
};

describe('validateEnv', () => {
  it('throws naming DATABASE_URL when it is missing', () => {
    expect(() => validateEnv({ FRONTEND_ORIGIN: valid.FRONTEND_ORIGIN })).toThrow(/DATABASE_URL/);
  });

  it('throws naming FRONTEND_ORIGIN when it is not a URL', () => {
    expect(() => validateEnv({ ...valid, FRONTEND_ORIGIN: 'localhost' })).toThrow(/FRONTEND_ORIGIN/);
  });

  it('defaults PORT to 3000', () => {
    expect(validateEnv(valid).PORT).toBe(3000);
  });

  it('reads PORT from a string, as environment variables always are', () => {
    expect(validateEnv({ ...valid, PORT: '8080' }).PORT).toBe(8080);
  });
});
