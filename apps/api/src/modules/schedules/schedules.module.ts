import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { ScheduleDispatchController, WorkflowSchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';

@Module({
  imports: [AuthModule, WorkspacesModule, WorkflowsModule],
  controllers: [WorkflowSchedulesController, ScheduleDispatchController],
  providers: [SchedulesService],
})
export class SchedulesModule {}
