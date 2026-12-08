import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { WorkflowsController } from './workflows.controller';
import { WorkflowsService } from './workflows.service';
import { WorkflowExecutionService } from './execution.service';
@Module({ imports: [AuthModule, WorkspacesModule], controllers: [WorkflowsController], providers: [WorkflowsService, WorkflowExecutionService], exports: [WorkflowExecutionService] })
export class WorkflowsModule {}
