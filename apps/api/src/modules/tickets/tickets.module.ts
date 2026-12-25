import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../database/prisma.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [AuthModule, PrismaModule, WorkspacesModule],
  controllers: [TicketsController],
  providers: [TicketsService],
})
export class TicketsModule {}
