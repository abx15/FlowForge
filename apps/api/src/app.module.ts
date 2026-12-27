import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthAwareThrottlerGuard } from './common/auth-throttler.guard';
import { ConfigModule } from '@nestjs/config';
import { CacheModule } from './common/cache/cache.module';
import { EmailModule } from './common/email/email.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { WorkspacesModule } from './modules/workspaces/workspaces.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { ExecutionsModule } from './modules/workflows/executions.module';
import { SchedulesModule } from './modules/schedules/schedules.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { CredentialsModule } from './modules/credentials/credentials.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { PlatformAdminModule } from './modules/platform-admin/platform-admin.module';
import { TicketsModule } from './modules/tickets/tickets.module';
import { AnnouncementsModule } from './modules/announcements/announcements.module';
import { ContactModule } from './modules/contact/contact.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Mirrors Next.js precedence: first existing file wins per variable.
      envFilePath: [
        `.env.${process.env.NODE_ENV}.local`,
        '.env.local',
        `.env.${process.env.NODE_ENV}`,
        '.env',
      ],
    }),
    CacheModule,
    EmailModule,
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
    HealthModule, AuthModule, WorkspacesModule, WorkflowsModule, ExecutionsModule,
    SchedulesModule, WebhooksModule, CredentialsModule, TemplatesModule, PlatformAdminModule,
    TicketsModule, AnnouncementsModule, ContactModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: AuthAwareThrottlerGuard }],
})
export class AppModule {}
