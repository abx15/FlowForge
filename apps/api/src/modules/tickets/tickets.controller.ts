import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Type } from 'class-transformer';
import { AccessTokenGuard, AuthenticatedRequest } from '../auth/access-token.guard';
import { TicketsService } from './tickets.service';

class CreateTicketDto {
  @IsString() @MinLength(3) @MaxLength(200) subject!: string;
  @IsString() @MinLength(10) @MaxLength(10_000) description!: string;
  @IsOptional() @IsIn(['GENERAL', 'BILLING', 'BUG', 'FEATURE_REQUEST', 'ACCOUNT']) category?: string;
  @IsOptional() @IsString() @MaxLength(64) workspaceId?: string;
}

class TicketReplyDto {
  @IsString() @MinLength(1) @MaxLength(10_000) body!: string;
}

class PageDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

@Controller('tickets')
@UseGuards(AccessTokenGuard)
export class TicketsController {
  constructor(private readonly tickets: TicketsService) {}

  @Get()
  list(@Req() req: AuthenticatedRequest, @Query() q: PageDto) {
    return this.tickets.listMine(req.user.sub, q.page);
  }

  @Post()
  create(@Req() req: AuthenticatedRequest, @Body() body: CreateTicketDto) {
    return this.tickets.create(req.user.sub, body);
  }

  @Get(':id')
  get(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.tickets.getMine(req.user.sub, id);
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.OK)
  reply(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: TicketReplyDto) {
    return this.tickets.reply(req.user.sub, id, body.body);
  }
}
