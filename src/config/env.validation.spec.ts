import { NodeEnvironment, validateEnvironment } from './env.validation';

describe('validateEnvironment', () => {
  const databaseUrl = 'postgresql://postgres:postgres@localhost:5432/dili';

  it('applies defaults when optional values are omitted', () => {
    const env = validateEnvironment({ DATABASE_URL: databaseUrl });

    expect(env.NODE_ENV).toBe(NodeEnvironment.Development);
    expect(env.PORT).toBe(3000);
    expect(env.DATABASE_URL).toBe(databaseUrl);
    expect(env.CORS_ORIGINS).toBeUndefined();
  });

  it('converts PORT to a number', () => {
    const env = validateEnvironment({
      DATABASE_URL: databaseUrl,
      PORT: '4000',
    });

    expect(env.PORT).toBe(4000);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => validateEnvironment({ PORT: '3000' })).toThrow(
      'DATABASE_URL must be a PostgreSQL connection string',
    );
  });

  it('rejects a non-PostgreSQL DATABASE_URL', () => {
    expect(() =>
      validateEnvironment({ DATABASE_URL: 'mysql://localhost:3306/dili' }),
    ).toThrow('DATABASE_URL must be a PostgreSQL connection string');
  });

  it('rejects an invalid PORT', () => {
    expect(() =>
      validateEnvironment({ DATABASE_URL: databaseUrl, PORT: 'not-a-port' }),
    ).toThrow('Invalid environment configuration');
  });
});
