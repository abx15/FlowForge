import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { ExecutionsController } from './executions.controller';
@Module({ imports: [AuthModule, WorkspacesModule], controllers: [ExecutionsController] })
export class ExecutionsModule {}
