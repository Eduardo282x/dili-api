import { randomUUID } from 'node:crypto';
import {
  createRefreshToken,
  matchesRefreshSecret,
  parseRefreshToken,
} from './refresh-token.util';

describe('refresh token utilities', () => {
  it('creates a session-bound token and verifies its hash', () => {
    const sessionId = randomUUID();
    const { token, hash } = createRefreshToken(sessionId);
    const parsed = parseRefreshToken(token);

    expect(parsed).not.toBeNull();
    expect(parsed?.sessionId).toBe(sessionId);
    expect(matchesRefreshSecret(parsed?.secret ?? '', hash)).toBe(true);
    expect(matchesRefreshSecret(`${parsed?.secret ?? ''}x`, hash)).toBe(false);
  });

  it('rejects malformed tokens without querying the database', () => {
    expect(parseRefreshToken('')).toBeNull();
    expect(parseRefreshToken('not-a-token')).toBeNull();
    expect(parseRefreshToken('not-a-uuid.short-secret')).toBeNull();
    expect(parseRefreshToken(`${randomUUID()}.short`)).toBeNull();
  });
});
