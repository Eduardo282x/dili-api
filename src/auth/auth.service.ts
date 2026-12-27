import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma, User, UserSession } from '../generated/prisma/client';
import { UserRole, UserStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import {
  AuthPrincipal,
  AuthResult,
  REGISTRATION_TOKEN_TTL_SECONDS,
  RequestMetadata,
  SocialLoginResult,
  TokenPair,
  VerifiedOAuthProfile,
} from './auth.types';
import {
  normalizeEmail,
  normalizeNationalId,
  toAuthUser,
  toSessionInfo,
} from './auth.mapper';
import { AdminLoginDto } from './dto/admin-login.dto';
import { CompleteSocialRegistrationDto } from './dto/complete-social-registration.dto';
import { DeviceInfoDto } from './dto/device-info.dto';
import { OAuthLoginDto } from './dto/oauth-login.dto';
import { OAuthVerifierService } from './oauth/oauth-verifier.service';
import { MAX_BCRYPT_PASSWORD_BYTES, PasswordService } from './password.service';
import {
  createRefreshToken,
  matchesRefreshSecret,
  parseRefreshToken,
} from './refresh-token.util';
import { TokenService } from './tokens/token.service';

const DUMMY_PASSWORD_HASH =
  '$2b$12$LflVM03x188RYtdWg3WL/OhZZ9.PKCZG7z9nDv0FWOL7EHZMq6Ski';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly oauthVerifier: OAuthVerifierService,
  ) {}

  async loginAdmin(
    dto: AdminLoginDto,
    metadata: RequestMetadata,
  ): Promise<AuthResult> {
    if (Buffer.byteLength(dto.password, 'utf8') > MAX_BCRYPT_PASSWORD_BYTES) {
      await this.passwords.compare(dto.password, DUMMY_PASSWORD_HASH);
      throw new UnauthorizedException('Invalid email or password');
    }

    const email = normalizeEmail(dto.email);
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { credential: true },
    });

    const credential =
      user?.role === UserRole.admin && user.deletedAt === null
        ? user.credential
        : null;
    const passwordMatches = await this.passwords.compare(
      dto.password,
      credential?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );

    if (
      !user ||
      user.deletedAt !== null ||
      user.role !== UserRole.admin ||
      !credential ||
      !passwordMatches
    ) {
      throw new UnauthorizedException('Invalid email or password');
    }

    this.assertActive(user);

    return this.startSession(user, dto.device, metadata);
  }

  async loginWithGoogle(
    dto: OAuthLoginDto,
    metadata: RequestMetadata,
  ): Promise<SocialLoginResult> {
    const profile = await this.oauthVerifier.verifyGoogleIdToken(
      dto.idToken,
      dto.nonce,
    );

    return this.loginWithOAuthProfile(profile, dto.device, metadata);
  }

  async loginWithApple(
    dto: OAuthLoginDto,
    metadata: RequestMetadata,
  ): Promise<SocialLoginResult> {
    const profile = await this.oauthVerifier.verifyAppleIdentityToken(
      dto.idToken,
      dto.nonce,
    );

    return this.loginWithOAuthProfile(profile, dto.device, metadata);
  }

  async completeSocialRegistration(
    dto: CompleteSocialRegistrationDto,
    metadata: RequestMetadata,
  ): Promise<AuthResult> {
    const payload = await this.tokens.verifyRegistrationToken(
      dto.registrationToken,
    );
    const providerKey = {
      provider: payload.provider,
      providerAccountId: payload.providerAccountId,
    };
    const email = normalizeEmail(payload.email);
    const nationalId = normalizeNationalId(dto.nationalId);

    const [existingAccount, existingEmail, existingNationalId] =
      await Promise.all([
        this.prisma.oAuthAccount.findUnique({
          where: { provider_providerAccountId: providerKey },
        }),
        this.prisma.user.findUnique({ where: { email } }),
        this.prisma.user.findUnique({ where: { nationalId } }),
      ]);

    if (existingAccount) {
      throw new ConflictException(
        'This social account is already registered. Sign in again',
      );
    }
    if (existingEmail) {
      throw new ConflictException('Email is already registered');
    }
    if (existingNationalId) {
      throw new ConflictException('National ID is already registered');
    }

    const sessionCredentials = this.createSessionCredentials();
    const now = new Date();

    try {
      const { user, session } = await this.prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            email,
            firstName: dto.firstName.trim(),
            lastName: dto.lastName.trim(),
            nationalId,
            phone: dto.phone.trim(),
            role: dto.role,
            status: UserStatus.active,
            emailVerifiedAt: payload.emailVerified ? now : null,
          },
        });

        await tx.oAuthAccount.create({
          data: {
            userId: createdUser.id,
            provider: payload.provider,
            providerAccountId: payload.providerAccountId,
            email,
          },
        });

        const createdSession = await this.replaceSession(
          tx,
          createdUser.id,
          dto.device,
          metadata,
          sessionCredentials,
        );

        return { user: createdUser, session: createdSession };
      });

      return this.buildAuthResult(
        user,
        session,
        sessionCredentials.refreshToken,
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Email, national ID or social account is already registered',
        );
      }
      throw error;
    }
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const parsed = parseRefreshToken(refreshToken);

    if (!parsed) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: parsed.sessionId },
      include: { user: true },
    });
    const now = new Date();

    if (
      !session ||
      !session.refreshTokenHash ||
      session.revokedAt !== null ||
      session.expiresAt <= now ||
      !matchesRefreshSecret(parsed.secret, session.refreshTokenHash)
    ) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    this.assertActive(session.user);

    const nextCredentials = createRefreshToken(session.id);
    const rotated = await this.prisma.userSession.updateMany({
      where: {
        id: session.id,
        refreshTokenHash: session.refreshTokenHash,
        revokedAt: null,
      },
      data: {
        refreshTokenHash: nextCredentials.hash,
        lastSeenAt: now,
      },
    });

    if (rotated.count !== 1) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const accessToken = await this.tokens.signAccessToken({
      sub: session.user.id,
      sid: session.id,
      role: session.user.role,
    });

    return {
      accessToken,
      refreshToken: nextCredentials.token,
      tokenType: 'Bearer',
      expiresIn: this.tokens.getAccessTtlSeconds(),
    };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: {
        refreshTokenHash: null,
        revokedAt: new Date(),
      },
    });
  }

  getCurrentPrincipal(principal: AuthPrincipal): AuthPrincipal {
    return principal;
  }

  private async loginWithOAuthProfile(
    profile: VerifiedOAuthProfile,
    device: DeviceInfoDto,
    metadata: RequestMetadata,
  ): Promise<SocialLoginResult> {
    const providerKey = {
      provider: profile.provider,
      providerAccountId: profile.providerAccountId,
    };
    const account = await this.prisma.oAuthAccount.findUnique({
      where: { provider_providerAccountId: providerKey },
      include: { user: true },
    });

    if (account) {
      this.assertSocialLoginAllowed(account.user);
      const result = await this.startSession(account.user, device, metadata);
      return { registrationRequired: false, ...result };
    }

    const existingUser = profile.email
      ? await this.prisma.user.findUnique({ where: { email: profile.email } })
      : null;

    if (existingUser) {
      this.assertSocialLoginAllowed(existingUser);

      if (
        !profile.emailVerified ||
        !profile.email ||
        existingUser.emailVerifiedAt === null
      ) {
        throw new ConflictException(
          'An account with this email already exists. Sign in with your original method',
        );
      }

      try {
        await this.prisma.oAuthAccount.create({
          data: {
            userId: existingUser.id,
            provider: profile.provider,
            providerAccountId: profile.providerAccountId,
            email: profile.email,
          },
        });
      } catch (error) {
        if (!isUniqueConstraintError(error)) {
          throw error;
        }

        const racedAccount = await this.prisma.oAuthAccount.findUnique({
          where: { provider_providerAccountId: providerKey },
        });

        if (!racedAccount || racedAccount.userId !== existingUser.id) {
          throw new ConflictException(
            'This social account is linked to another user',
          );
        }
      }

      const result = await this.startSession(existingUser, device, metadata);
      return { registrationRequired: false, ...result };
    }

    if (!profile.email) {
      throw new UnauthorizedException(
        'The provider did not share an email address. A verified email is required',
      );
    }

    if (!profile.emailVerified) {
      throw new UnauthorizedException(
        'A verified email is required to create an account',
      );
    }

    const registrationToken = await this.tokens.signRegistrationToken({
      provider: profile.provider,
      providerAccountId: profile.providerAccountId,
      email: profile.email,
      emailVerified: profile.emailVerified,
      givenName: profile.givenName,
      familyName: profile.familyName,
    });

    return {
      registrationRequired: true,
      registrationToken,
      expiresIn: REGISTRATION_TOKEN_TTL_SECONDS,
    };
  }

  private async startSession(
    user: User,
    device: DeviceInfoDto,
    metadata: RequestMetadata,
  ): Promise<AuthResult> {
    const credentials = this.createSessionCredentials();
    const session = await this.prisma.$transaction((tx) =>
      this.replaceSession(tx, user.id, device, metadata, credentials),
    );

    return this.buildAuthResult(user, session, credentials.refreshToken);
  }

  private createSessionCredentials(): {
    sessionId: string;
    refreshToken: string;
    refreshTokenHash: string;
    expiresAt: Date;
  } {
    const sessionId = randomUUID();
    const { token, hash } = createRefreshToken(sessionId);
    const expiresAt = new Date(
      Date.now() + this.tokens.getRefreshTtlDays() * 24 * 60 * 60 * 1000,
    );

    return {
      sessionId,
      refreshToken: token,
      refreshTokenHash: hash,
      expiresAt,
    };
  }

  private async replaceSession(
    client: Prisma.TransactionClient,
    userId: string,
    device: DeviceInfoDto,
    metadata: RequestMetadata,
    credentials: {
      sessionId: string;
      refreshTokenHash: string;
      expiresAt: Date;
    },
  ): Promise<UserSession> {
    // Each login gets a new session id. Reusing the old row would leave access
    // tokens from the previous device valid because their `sid` would still match.
    await client.userSession.deleteMany({ where: { userId } });

    return client.userSession.create({
      data: {
        id: credentials.sessionId,
        userId,
        deviceId: device.deviceId.trim(),
        platform: device.platform,
        deviceName: device.deviceName?.trim() || null,
        userAgent: metadata.userAgent?.slice(0, 512) || null,
        ipAddress: metadata.ipAddress?.slice(0, 45) || null,
        refreshTokenHash: credentials.refreshTokenHash,
        expiresAt: credentials.expiresAt,
      },
    });
  }

  private async buildAuthResult(
    user: User,
    session: UserSession,
    refreshToken: string,
  ): Promise<AuthResult> {
    const accessToken = await this.tokens.signAccessToken({
      sub: user.id,
      sid: session.id,
      role: user.role,
    });

    return {
      user: toAuthUser(user),
      session: toSessionInfo(session),
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.tokens.getAccessTtlSeconds(),
    };
  }

  private assertActive(user: User): void {
    if (user.deletedAt !== null || user.status !== UserStatus.active) {
      throw new ForbiddenException('Account is not active');
    }
  }

  private assertSocialLoginAllowed(user: User): void {
    if (user.role === UserRole.admin) {
      throw new ForbiddenException(
        'Admin accounts must sign in with email and password',
      );
    }

    this.assertActive(user);
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}
