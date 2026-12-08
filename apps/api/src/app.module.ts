import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { WorkspacesModule } from './modules/workspaces/workspaces.module';
import { WorkflowsModule } from './modules/workflows/workflows.module';
import { ExecutionsModule } from './modules/workflows/executions.module';
import { SchedulesModule } from './modules/schedules/schedules.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { CredentialsModule } from './modules/credentials/credentials.module';
import { TemplatesModule } from './modules/templates/templates.module';

@Module({ imports: [ConfigModule.forRoot({ isGlobal: true }), HealthModule, AuthModule, WorkspacesModule, WorkflowsModule, ExecutionsModule, SchedulesModule, WebhooksModule, CredentialsModule, TemplatesModule] })
export class AppModule {}
