import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface RefreshTokenParts {
  sessionId: string;
  secret: string;
}

export function createRefreshToken(sessionId: string): {
  token: string;
  hash: string;
} {
  const secret = randomBytes(32).toString('base64url');

  return {
    token: `${sessionId}.${secret}`,
    hash: hashRefreshSecret(secret),
  };
}

export function parseRefreshToken(token: string): RefreshTokenParts | null {
  const separator = token.indexOf('.');

  if (separator <= 0 || separator === token.length - 1) {
    return null;
  }

  const sessionId = token.slice(0, separator);
  const secret = token.slice(separator + 1);

  if (!UUID_PATTERN.test(sessionId) || secret.length < 20) {
    return null;
  }

  return { sessionId, secret };
}

export function matchesRefreshSecret(
  secret: string,
  storedHash: string,
): boolean {
  const computed = Buffer.from(hashRefreshSecret(secret), 'hex');
  const stored = Buffer.from(storedHash, 'hex');

  return computed.length === stored.length && timingSafeEqual(computed, stored);
}

function hashRefreshSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex');
}
