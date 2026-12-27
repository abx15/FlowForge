import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { ScheduleDispatchController, WorkflowSchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';
import { SchedulerRunnerService } from './scheduler-runner.service';

@Module({
  imports: [AuthModule, WorkspacesModule, WorkflowsModule, WebhooksModule],
  controllers: [WorkflowSchedulesController, ScheduleDispatchController],
  providers: [SchedulesService, SchedulerRunnerService],
})
export class SchedulesModule {}
