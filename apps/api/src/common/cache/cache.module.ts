import { Global, Injectable, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import IORedis from 'ioredis';

const DEFAULT_TTL_SECONDS = 30;
const MAX_TTL_SECONDS = 300;

/**
 * Thin Redis cache-aside layer. Every operation fails open: when REDIS_URL is
 * unset (local dev) or Redis is unreachable, callers transparently fall back
 * to the database. Cache is never a source of truth — PostgreSQL is.
 */
@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private readonly client?: IORedis;

  constructor() {
    const redisUrl = process.env.REDIS_URL;
    if (redisUrl) {
      this.client = new IORedis(redisUrl, { maxRetriesPerRequest: 2, enableReadyCheck: true });
      this.client.on('error', (error) => this.logger.warn(`Redis cache error: ${error.message}`));
    }
  }

  get enabled() {
    return Boolean(this.client);
  }

  async get<T>(key: string): Promise<T | undefined> {
    if (!this.client) return undefined;
    try {
      const raw = await this.client.get(key);
      return raw === null ? undefined : (JSON.parse(raw) as T);
    } catch {
      return undefined;
    }
  }

  async set(key: string, value: unknown, ttlSeconds = DEFAULT_TTL_SECONDS): Promise<void> {
    if (!this.client) return;
    const ttl = Math.min(Math.max(Math.trunc(ttlSeconds), 1), MAX_TTL_SECONDS);
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttl);
    } catch {
      // Fail open — cache write failures must never break requests.
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (!this.client || keys.length === 0) return;
    try {
      await this.client.del(...keys);
    } catch {
      // Fail open.
    }
  }

  async ping(): Promise<'PONG' | 'disabled' | 'unavailable'> {
    if (!this.client) return 'disabled';
    try {
      return (await this.client.ping()) as 'PONG';
    } catch {
      return 'unavailable';
    }
  }

  async onModuleDestroy() {
    if (this.client) await this.client.quit().catch(() => undefined);
  }
}

@Global()
@Module({ providers: [CacheService], exports: [CacheService] })
export class CacheModule {}
