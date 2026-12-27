import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { OAuthProvider } from '../../generated/prisma/enums';
import { VerifiedOAuthProfile } from '../auth.types';
import { normalizeEmail } from '../auth.mapper';

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);
const APPLE_JWKS = createRemoteJWKSet(
  new URL('https://appleid.apple.com/auth/keys'),
);

@Injectable()
export class OAuthVerifierService {
  private readonly googleClientIds: string[];
  private readonly appleClientIds: string[];

  constructor(config: ConfigService) {
    this.googleClientIds = parseClientIds(
      config.get<string>('GOOGLE_CLIENT_IDS'),
    );
    this.appleClientIds = parseClientIds(
      config.get<string>('APPLE_CLIENT_IDS'),
    );
  }

  async verifyGoogleIdToken(
    idToken: string,
    expectedNonce?: string,
  ): Promise<VerifiedOAuthProfile> {
    if (this.googleClientIds.length === 0) {
      throw new ServiceUnavailableException('Google sign-in is not configured');
    }

    let payload: JWTPayload;

    try {
      ({ payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
        issuer: ['accounts.google.com', 'https://accounts.google.com'],
        audience: this.googleClientIds,
        algorithms: ['RS256'],
        clockTolerance: 30,
      }));
    } catch {
      throw new UnauthorizedException('Invalid Google ID token');
    }

    this.assertNonce(payload, expectedNonce, 'Google');

    const providerAccountId = stringClaim(payload.sub);
    if (!providerAccountId) {
      throw new UnauthorizedException('Invalid Google ID token');
    }

    const email = stringClaim(payload.email);

    return {
      provider: OAuthProvider.google,
      providerAccountId,
      email: email ? normalizeEmail(email) : undefined,
      emailVerified: isEmailVerified(payload.email_verified),
      givenName: stringClaim(payload.given_name),
      familyName: stringClaim(payload.family_name),
    };
  }

  async verifyAppleIdentityToken(
    identityToken: string,
    expectedNonce?: string,
  ): Promise<VerifiedOAuthProfile> {
    if (this.appleClientIds.length === 0) {
      throw new ServiceUnavailableException('Apple sign-in is not configured');
    }

    let payload: JWTPayload;

    try {
      ({ payload } = await jwtVerify(identityToken, APPLE_JWKS, {
        issuer: 'https://appleid.apple.com',
        audience: this.appleClientIds,
        algorithms: ['RS256'],
        clockTolerance: 30,
      }));
    } catch {
      throw new UnauthorizedException('Invalid Apple identity token');
    }

    this.assertNonce(payload, expectedNonce, 'Apple');

    const providerAccountId = stringClaim(payload.sub);
    if (!providerAccountId) {
      throw new UnauthorizedException('Invalid Apple identity token');
    }

    const email = stringClaim(payload.email);

    return {
      provider: OAuthProvider.apple,
      providerAccountId,
      email: email ? normalizeEmail(email) : undefined,
      emailVerified: isEmailVerified(payload.email_verified),
    };
  }

  private assertNonce(
    payload: JWTPayload,
    expectedNonce: string | undefined,
    provider: 'Google' | 'Apple',
  ): void {
    const tokenNonce = stringClaim(payload.nonce);

    if (expectedNonce !== undefined) {
      if (tokenNonce !== expectedNonce) {
        throw new UnauthorizedException(`Invalid ${provider} token nonce`);
      }
      return;
    }

    if (tokenNonce !== undefined) {
      throw new UnauthorizedException(`${provider} token nonce is required`);
    }
  }
}

function parseClientIds(value: string | undefined): string[] {
  if (!value) {
    return [];
  }

  return [
    ...new Set(
      value
        .split(',')
        .map((clientId) => clientId.trim())
        .filter((clientId) => clientId.length > 0),
    ),
  ];
}

function stringClaim(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function isEmailVerified(value: unknown): boolean {
  return value === true || value === 'true';
}
