import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OAuthVerifierService } from './oauth/oauth-verifier.service';
import { PasswordService } from './password.service';
import { TokenService } from './tokens/token.service';

@Module({
  imports: [
    PrismaModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const issuer = config.get<string>('JWT_ISSUER', 'dili-api');
        const audience = config.get<string>('JWT_AUDIENCE', 'dili-clients');

        return {
          secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
          signOptions: {
            expiresIn: config.get<number>('JWT_ACCESS_TTL_MINUTES', 15) * 60,
            issuer,
            audience,
          },
          verifyOptions: {
            issuer,
            audience,
          },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, TokenService, OAuthVerifierService],
  exports: [PasswordService, TokenService],
})
export class AuthModule {}
