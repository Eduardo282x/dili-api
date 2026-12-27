import { DEVELOPMENT_CORS_ORIGINS, resolveCorsOrigins } from './cors.config';
import { NodeEnvironment } from './env.validation';

describe('resolveCorsOrigins', () => {
  it('uses local development origins outside production when none are configured', () => {
    expect(resolveCorsOrigins(undefined, NodeEnvironment.Development)).toEqual(
      DEVELOPMENT_CORS_ORIGINS,
    );
    expect(resolveCorsOrigins('  ', NodeEnvironment.Test)).toEqual(
      DEVELOPMENT_CORS_ORIGINS,
    );
  });

  it('requires explicit origins in production', () => {
    expect(() =>
      resolveCorsOrigins(undefined, NodeEnvironment.Production),
    ).toThrow('CORS_ORIGINS must contain at least one allowed origin');
  });

  it('parses, normalizes and deduplicates configured origins', () => {
    expect(
      resolveCorsOrigins(
        'http://localhost:5173/, https://app.example.com, http://localhost:5173',
        NodeEnvironment.Production,
      ),
    ).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('rejects invalid origins and wildcards', () => {
    expect(() => resolveCorsOrigins('*', NodeEnvironment.Production)).toThrow(
      'Invalid CORS origin',
    );
    expect(() =>
      resolveCorsOrigins(
        'https://app.example.com/path',
        NodeEnvironment.Production,
      ),
    ).toThrow('CORS origin must not include a path');
    expect(() =>
      resolveCorsOrigins('ftp://app.example.com', NodeEnvironment.Production),
    ).toThrow('CORS origin must use http or https');
    expect(() =>
      resolveCorsOrigins(
        'https://app.example.com,,https://admin.example.com',
        NodeEnvironment.Production,
      ),
    ).toThrow('CORS_ORIGINS contains an empty origin');
  });
});
