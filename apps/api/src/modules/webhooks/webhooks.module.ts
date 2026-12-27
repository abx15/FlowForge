import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { WebhookIngressController, WorkflowWebhooksController } from './webhooks.controller';
import { WebhooksService } from './webhooks.service';

@Module({
  imports: [AuthModule, WorkspacesModule, WorkflowsModule],
  controllers: [WorkflowWebhooksController, WebhookIngressController],
  providers: [WebhooksService],
  exports: [WebhooksService],
})
export class WebhooksModule {}
