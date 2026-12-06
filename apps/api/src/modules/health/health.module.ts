import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { PrismaModule, PrismaService } from '../database/prisma.module';

@Controller()
class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('/health')
  async health() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', service: 'flowforge-api', dependencies: { postgres: 'ok' }, timestamp: new Date().toISOString() };
    } catch {
      throw new ServiceUnavailableException({ status: 'degraded', service: 'flowforge-api', dependencies: { postgres: 'unavailable' } });
    }
  }
}

@Module({ imports: [PrismaModule], controllers: [HealthController] })
export class HealthModule {}
