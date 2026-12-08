import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { WorkflowsModule } from './workflows.module';
import { ExecutionsController } from './executions.controller';
@Module({ imports: [AuthModule, WorkspacesModule, WorkflowsModule], controllers: [ExecutionsController] })
export class ExecutionsModule {}
