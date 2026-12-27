import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { ResponseMessage } from '../common/http/response-message.decorator';
import type {
  AuthPrincipal,
  AuthResult,
  RequestMetadata,
  SessionInfo,
  SocialLoginResult,
  TokenPair,
} from './auth.types';
import { AuthService } from './auth.service';
import {
  CurrentPrincipal,
  CurrentSession,
} from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { AdminLoginDto } from './dto/admin-login.dto';
import { CompleteSocialRegistrationDto } from './dto/complete-social-registration.dto';
import { OAuthLoginDto } from './dto/oauth-login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @ResponseMessage('Login successful')
  @Post('login')
  login(
    @Body() body: AdminLoginDto,
    @Req() request: Request,
  ): Promise<AuthResult> {
    return this.authService.loginAdmin(body, getRequestMetadata(request));
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @ResponseMessage('Authentication successful')
  @Post('google')
  loginWithGoogle(
    @Body() body: OAuthLoginDto,
    @Req() request: Request,
  ): Promise<SocialLoginResult> {
    return this.authService.loginWithGoogle(body, getRequestMetadata(request));
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @ResponseMessage('Authentication successful')
  @Post('apple')
  loginWithApple(
    @Body() body: OAuthLoginDto,
    @Req() request: Request,
  ): Promise<SocialLoginResult> {
    return this.authService.loginWithApple(body, getRequestMetadata(request));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ResponseMessage('Registration completed successfully')
  @Post('social/complete')
  completeSocialRegistration(
    @Body() body: CompleteSocialRegistrationDto,
    @Req() request: Request,
  ): Promise<AuthResult> {
    return this.authService.completeSocialRegistration(
      body,
      getRequestMetadata(request),
    );
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @ResponseMessage('Token refreshed successfully')
  @Post('refresh')
  refresh(@Body() body: RefreshTokenDto): Promise<TokenPair> {
    return this.authService.refresh(body.refreshToken);
  }

  @HttpCode(200)
  @ResponseMessage('Logged out successfully')
  @Post('logout')
  async logout(@CurrentSession() session: SessionInfo): Promise<void> {
    await this.authService.logout(session.id);
  }

  @ResponseMessage('Current session retrieved')
  @Get('me')
  me(@CurrentPrincipal() principal: AuthPrincipal): AuthPrincipal {
    return this.authService.getCurrentPrincipal(principal);
  }
}

function getRequestMetadata(request: Request): RequestMetadata {
  return {
    ipAddress: request.ip,
    userAgent: request.get('user-agent'),
  };
}
