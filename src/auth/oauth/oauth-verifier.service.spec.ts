import { ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { OAuthVerifierService } from './oauth-verifier.service';

describe('OAuthVerifierService', () => {
  const config = {
    get: jest.fn().mockReturnValue(undefined),
  } as unknown as ConfigService;
  const service = new OAuthVerifierService(config);

  it('reports Google sign-in as unavailable when no client IDs are configured', async () => {
    await expect(service.verifyGoogleIdToken('token')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('reports Apple sign-in as unavailable when no client IDs are configured', async () => {
    await expect(
      service.verifyAppleIdentityToken('token'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
