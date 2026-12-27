import { NodeEnvironment, validateEnvironment } from './env.validation';

describe('validateEnvironment', () => {
  const databaseUrl = 'postgresql://postgres:postgres@localhost:5432/dili';
  const jwtSecret = 'test-jwt-access-secret-with-at-least-32-characters';

  it('applies defaults when optional values are omitted', () => {
    const env = validateEnvironment({
      DATABASE_URL: databaseUrl,
      JWT_ACCESS_SECRET: jwtSecret,
    });

    expect(env.NODE_ENV).toBe(NodeEnvironment.Development);
    expect(env.PORT).toBe(3000);
    expect(env.DATABASE_URL).toBe(databaseUrl);
    expect(env.CORS_ORIGINS).toBeUndefined();
    expect(env.JWT_ISSUER).toBe('dili-api');
    expect(env.JWT_AUDIENCE).toBe('dili-clients');
    expect(env.JWT_ACCESS_TTL_MINUTES).toBe(15);
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(30);
    expect(env.BCRYPT_ROUNDS).toBe(12);
  });

  it('converts numeric values', () => {
    const env = validateEnvironment({
      DATABASE_URL: databaseUrl,
      JWT_ACCESS_SECRET: jwtSecret,
      PORT: '4000',
      JWT_ACCESS_TTL_MINUTES: '5',
      REFRESH_TOKEN_TTL_DAYS: '7',
      BCRYPT_ROUNDS: '11',
    });

    expect(env.PORT).toBe(4000);
    expect(env.JWT_ACCESS_TTL_MINUTES).toBe(5);
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(7);
    expect(env.BCRYPT_ROUNDS).toBe(11);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => validateEnvironment({ JWT_ACCESS_SECRET: jwtSecret })).toThrow(
      'DATABASE_URL must be a PostgreSQL connection string',
    );
  });

  it('rejects a non-PostgreSQL DATABASE_URL', () => {
    expect(() =>
      validateEnvironment({
        DATABASE_URL: 'mysql://localhost:3306/dili',
        JWT_ACCESS_SECRET: jwtSecret,
      }),
    ).toThrow('DATABASE_URL must be a PostgreSQL connection string');
  });

  it('rejects an invalid PORT', () => {
    expect(() =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        JWT_ACCESS_SECRET: jwtSecret,
        PORT: 'not-a-port',
      }),
    ).toThrow('Invalid environment configuration');
  });

  it('rejects a missing or short JWT_ACCESS_SECRET', () => {
    expect(() => validateEnvironment({ DATABASE_URL: databaseUrl })).toThrow(
      'JWT_ACCESS_SECRET must be at least 32 characters',
    );
    expect(() =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        JWT_ACCESS_SECRET: 'too-short',
      }),
    ).toThrow('JWT_ACCESS_SECRET must be at least 32 characters');
  });

  it('rejects unsafe bcrypt rounds', () => {
    expect(() =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        JWT_ACCESS_SECRET: jwtSecret,
        BCRYPT_ROUNDS: '4',
      }),
    ).toThrow('Invalid environment configuration');
  });

  it('requires OAuth client IDs in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: NodeEnvironment.Production,
        DATABASE_URL: databaseUrl,
        JWT_ACCESS_SECRET: jwtSecret,
      }),
    ).toThrow('GOOGLE_CLIENT_IDS is required in production');

    expect(() =>
      validateEnvironment({
        NODE_ENV: NodeEnvironment.Production,
        DATABASE_URL: databaseUrl,
        JWT_ACCESS_SECRET: jwtSecret,
        GOOGLE_CLIENT_IDS: 'google-client',
      }),
    ).toThrow('APPLE_CLIENT_IDS is required in production');
  });

  it('accepts production with OAuth client IDs', () => {
    const env = validateEnvironment({
      NODE_ENV: NodeEnvironment.Production,
      DATABASE_URL: databaseUrl,
      JWT_ACCESS_SECRET: jwtSecret,
      GOOGLE_CLIENT_IDS: 'google-client',
      APPLE_CLIENT_IDS: 'apple-client',
    });

    expect(env.NODE_ENV).toBe(NodeEnvironment.Production);
    expect(env.GOOGLE_CLIENT_IDS).toBe('google-client');
    expect(env.APPLE_CLIENT_IDS).toBe('apple-client');
  });
});
