import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  AccessTokenPayload,
  REGISTRATION_TOKEN_TTL_SECONDS,
  RegistrationTokenPayload,
} from '../auth.types';

@Injectable()
export class TokenService {
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlDays: number;

  constructor(
    private readonly jwtService: JwtService,
    config: ConfigService,
  ) {
    this.accessTtlSeconds =
      config.get<number>('JWT_ACCESS_TTL_MINUTES', 15) * 60;
    this.refreshTtlDays = config.get<number>('REFRESH_TOKEN_TTL_DAYS', 30);
  }

  getAccessTtlSeconds(): number {
    return this.accessTtlSeconds;
  }

  getRefreshTtlDays(): number {
    return this.refreshTtlDays;
  }

  signAccessToken(payload: {
    sub: string;
    sid: string;
    role: AccessTokenPayload['role'];
  }): Promise<string> {
    return this.jwtService.signAsync({
      ...payload,
      type: 'access',
    });
  }

  signRegistrationToken(
    payload: Omit<RegistrationTokenPayload, 'type' | 'iat' | 'exp'>,
  ): Promise<string> {
    return this.jwtService.signAsync(
      {
        ...payload,
        type: 'registration',
      },
      { expiresIn: REGISTRATION_TOKEN_TTL_SECONDS },
    );
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    try {
      const payload =
        await this.jwtService.verifyAsync<AccessTokenPayload>(token);

      if (
        payload.type !== 'access' ||
        typeof payload.sub !== 'string' ||
        typeof payload.sid !== 'string'
      ) {
        throw new Error('Invalid access token payload');
      }

      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  async verifyRegistrationToken(
    token: string,
  ): Promise<RegistrationTokenPayload> {
    try {
      const payload =
        await this.jwtService.verifyAsync<RegistrationTokenPayload>(token);

      if (
        payload.type !== 'registration' ||
        typeof payload.provider !== 'string' ||
        typeof payload.providerAccountId !== 'string' ||
        typeof payload.email !== 'string' ||
        typeof payload.emailVerified !== 'boolean'
      ) {
        throw new Error('Invalid registration token payload');
      }

      return payload;
    } catch {
      throw new UnauthorizedException('Invalid or expired registration token');
    }
  }
}
