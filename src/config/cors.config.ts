import { NodeEnvironment } from './env.validation';

export const CORS_METHODS = [
  'GET',
  'HEAD',
  'PUT',
  'PATCH',
  'POST',
  'DELETE',
  'OPTIONS',
];

export const DEVELOPMENT_CORS_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
];

export function resolveCorsOrigins(
  rawOrigins: string | undefined,
  nodeEnv: NodeEnvironment,
): string[] {
  const configuredOrigins = rawOrigins?.trim();

  if (!configuredOrigins) {
    if (nodeEnv === NodeEnvironment.Production) {
      throw new Error(
        'CORS_ORIGINS must contain at least one allowed origin in production',
      );
    }

    return [...DEVELOPMENT_CORS_ORIGINS];
  }

  const origins = configuredOrigins
    .split(',')
    .map((origin) => normalizeOrigin(origin));

  return [...new Set(origins)];
}

function normalizeOrigin(value: string): string {
  const origin = value.trim();

  if (!origin) {
    throw new Error('CORS_ORIGINS contains an empty origin');
  }

  let url: URL;

  try {
    url = new URL(origin);
  } catch {
    throw new Error(`Invalid CORS origin: "${origin}"`);
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`CORS origin must use http or https: "${origin}"`);
  }

  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== '/' && url.pathname !== '')
  ) {
    throw new Error(
      `CORS origin must not include a path, query, hash or credentials: "${origin}"`,
    );
  }

  return url.origin;
}
