import type { ConfigService } from '@nestjs/config';
import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const config = {
    get: jest.fn().mockReturnValue(4),
  } as unknown as ConfigService;
  const service = new PasswordService(config);

  it('hashes and verifies a password with bcrypt', async () => {
    const passwordHash = await service.hash('AdminPass123!');

    expect(passwordHash).toMatch(/^\$2[aby]\$/);
    await expect(service.compare('AdminPass123!', passwordHash)).resolves.toBe(
      true,
    );
    await expect(service.compare('WrongPass123!', passwordHash)).resolves.toBe(
      false,
    );
  });

  it('rejects passwords longer than 72 bytes', async () => {
    await expect(service.hash('a'.repeat(73))).rejects.toThrow(
      'Password must not exceed 72 bytes',
    );
  });
});
