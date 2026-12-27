import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../database/prisma.module';
import { PlatformAdminController } from './platform-admin.controller';
import { PlatformAdminService } from './platform-admin.service';
import { PlatformRoleGuard } from '../auth/platform-role.guard';
import { PlatformPermissionGuard } from '../auth/platform-permission.guard';
import { WorkflowsModule } from '../workflows/workflows.module';

@Module({
  imports: [AuthModule, PrismaModule, WorkflowsModule],
  controllers: [PlatformAdminController],
  providers: [PlatformAdminService, PlatformRoleGuard, PlatformPermissionGuard],
})
export class PlatformAdminModule {}
