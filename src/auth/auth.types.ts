import type { Request } from 'express';
import type {
  DevicePlatform,
  OAuthProvider,
  UserRole,
  UserStatus,
} from '../generated/prisma/enums';

export const REGISTRATION_TOKEN_TTL_SECONDS = 10 * 60;

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  nationalId: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
}

export interface SessionInfo {
  id: string;
  deviceId: string;
  platform: DevicePlatform;
  deviceName: string | null;
  lastSeenAt: Date;
  expiresAt: Date;
}

export interface AuthPrincipal {
  user: AuthUser;
  session: SessionInfo;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface AuthResult extends TokenPair {
  user: AuthUser;
  session: SessionInfo;
}

export interface RegistrationRequiredResult {
  registrationRequired: true;
  registrationToken: string;
  expiresIn: number;
}

export type SocialLoginResult =
  (AuthResult & { registrationRequired: false }) | RegistrationRequiredResult;

export interface AccessTokenPayload {
  sub: string;
  sid: string;
  role: UserRole;
  type: 'access';
  iat?: number;
  exp?: number;
}

export interface RegistrationTokenPayload {
  type: 'registration';
  provider: OAuthProvider;
  providerAccountId: string;
  email: string;
  emailVerified: boolean;
  givenName?: string;
  familyName?: string;
  iat?: number;
  exp?: number;
}

export interface VerifiedOAuthProfile {
  provider: OAuthProvider;
  providerAccountId: string;
  email?: string;
  emailVerified: boolean;
  givenName?: string;
  familyName?: string;
}

export interface RequestMetadata {
  ipAddress?: string;
  userAgent?: string;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthPrincipal;
}
