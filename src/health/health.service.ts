import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface HealthResponse {
  status: 'ok' | 'error';
  database: 'up' | 'down';
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthResponse> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;

      return { status: 'ok', database: 'up' };
    } catch {
      this.logger.warn('Database health check failed');
      throw new ServiceUnavailableException({
        message: 'Service Unavailable',
        status: 'error',
        database: 'down',
      });
    }
  }
}
