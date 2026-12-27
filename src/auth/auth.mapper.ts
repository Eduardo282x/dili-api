import type { User, UserSession } from '../generated/prisma/client';
import { AuthUser, SessionInfo } from './auth.types';

export type AuthUserSource = Pick<
  User,
  | 'id'
  | 'email'
  | 'firstName'
  | 'lastName'
  | 'nationalId'
  | 'phone'
  | 'role'
  | 'status'
>;

export type SessionInfoSource = Pick<
  UserSession,
  'id' | 'deviceId' | 'platform' | 'deviceName' | 'lastSeenAt' | 'expiresAt'
>;

export function toAuthUser(user: AuthUserSource): AuthUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    nationalId: user.nationalId,
    phone: user.phone,
    role: user.role,
    status: user.status,
  };
}

export function toSessionInfo(session: SessionInfoSource): SessionInfo {
  return {
    id: session.id,
    deviceId: session.deviceId,
    platform: session.platform,
    deviceName: session.deviceName,
    lastSeenAt: session.lastSeenAt,
    expiresAt: session.expiresAt,
  };
}

export function normalizeEmail(email: string): string {
  return email.trim().normalize('NFC').toLowerCase();
}

export function normalizeNationalId(nationalId: string): string {
  return nationalId.trim().toUpperCase();
}
