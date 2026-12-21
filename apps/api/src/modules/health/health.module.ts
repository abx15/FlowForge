import { Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { CacheService } from '../../common/cache/cache.module';
import { PrismaModule, PrismaService } from '../database/prisma.module';

@Controller()
class HealthController {
  constructor(private readonly prisma: PrismaService, private readonly cache: CacheService) {}

  @Get('/health')
  async health() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', service: 'flowforge-api', dependencies: { postgres: 'ok' }, timestamp: new Date().toISOString() };
    } catch {
      throw new ServiceUnavailableException({ status: 'degraded', service: 'flowforge-api', dependencies: { postgres: 'unavailable' } });
    }
  }

  /** Readiness probe: verifies every dependency a request needs. Render/load balancers should route traffic only on 200. */
  @Get('/health/ready')
  async ready() {
    const dependencies: Record<string, string> = {};
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dependencies.postgres = 'ok';
    } catch {
      dependencies.postgres = 'unavailable';
    }
    const redis = await this.cache.ping();
    dependencies.redis = redis === 'disabled' ? 'disabled' : redis === 'PONG' ? 'ok' : 'unavailable';

    const ready = dependencies.postgres === 'ok' && dependencies.redis !== 'unavailable';
    const body = { status: ready ? 'ready' : 'degraded', service: 'flowforge-api', dependencies, timestamp: new Date().toISOString() };
    if (!ready) throw new ServiceUnavailableException(body);
    return body;
  }
}

@Module({ imports: [PrismaModule], controllers: [HealthController] })
export class HealthModule {}
