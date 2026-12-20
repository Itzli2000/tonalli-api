import { validateEnv } from './env.validation';

const valid = {
  DATABASE_URL: 'postgres://user:pass@localhost:5433/db',
  FRONTEND_ORIGIN: 'http://localhost:5173',
  SESSION_SECRET: 'a-test-session-secret-that-is-long-enough',
  HAE_TOKEN_SHA256: 'a'.repeat(64),
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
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

  it('throws naming SESSION_SECRET when it is shorter than 32 characters', () => {
    expect(() => validateEnv({ ...valid, SESSION_SECRET: 'too-short' })).toThrow(/SESSION_SECRET/);
  });

  it('throws naming HAE_TOKEN_SHA256 when it is not 64 lowercase hex characters', () => {
    expect(() => validateEnv({ ...valid, HAE_TOKEN_SHA256: 'not-a-hash' })).toThrow(/HAE_TOKEN_SHA256/);
  });

  it('throws naming ENCRYPTION_KEY when it is missing', () => {
    expect(() => validateEnv({ ...valid, ENCRYPTION_KEY: undefined })).toThrow(/ENCRYPTION_KEY/);
  });

  it('throws naming ENCRYPTION_KEY when it is not 32 bytes in base64', () => {
    const sixteenBytes = Buffer.alloc(16, 7).toString('base64');
    expect(() => validateEnv({ ...valid, ENCRYPTION_KEY: sixteenBytes })).toThrow(/ENCRYPTION_KEY/);
  });

  it('accepts a key made with openssl rand -base64 32', () => {
    expect(validateEnv(valid).ENCRYPTION_KEY).toBe(valid.ENCRYPTION_KEY);
  });
});
