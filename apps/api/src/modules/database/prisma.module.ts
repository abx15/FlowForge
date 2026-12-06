import { Global, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@flowforge/database';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  // Prisma connects lazily on the first query. Do not make API boot depend on
  // database availability; /health reports dependency readiness separately.
  async onModuleDestroy() {
    await this.$disconnect();
  }
}

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}
