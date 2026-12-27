import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { compare, hash } from 'bcrypt';

export const MAX_BCRYPT_PASSWORD_BYTES = 72;

@Injectable()
export class PasswordService {
  private readonly rounds: number;

  constructor(config: ConfigService) {
    this.rounds = config.get<number>('BCRYPT_ROUNDS', 12);
  }

  async hash(password: string): Promise<string> {
    if (Buffer.byteLength(password, 'utf8') > MAX_BCRYPT_PASSWORD_BYTES) {
      throw new Error(
        `Password must not exceed ${MAX_BCRYPT_PASSWORD_BYTES} bytes`,
      );
    }

    return hash(password, this.rounds);
  }

  compare(password: string, passwordHash: string): Promise<boolean> {
    return compare(password, passwordHash);
  }
}
