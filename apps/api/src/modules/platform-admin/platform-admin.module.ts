import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../database/prisma.module';
import { PlatformAdminController } from './platform-admin.controller';
import { PlatformAdminService } from './platform-admin.service';
import { PlatformRoleGuard } from '../auth/platform-role.guard';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [PlatformAdminController],
  providers: [PlatformAdminService, PlatformRoleGuard],
})
export class PlatformAdminModule {}
