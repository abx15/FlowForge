import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { auditEvent } from '../../common/audit';

const ticketCategories = ['GENERAL', 'BILLING', 'BUG', 'FEATURE_REQUEST', 'ACCOUNT'] as const;
const PAGE_SIZE = 25;

@Injectable()
export class TicketsService {
  constructor(private readonly prisma: PrismaService, private readonly workspaces: WorkspacesService) {}

  async create(userId: string, input: { subject: string; description: string; category?: string; workspaceId?: string }) {
    if (input.workspaceId) await this.workspaces.assertMember(userId, input.workspaceId);
    const category = (input.category ?? 'GENERAL').toUpperCase();
    if (!ticketCategories.includes(category as (typeof ticketCategories)[number])) {
      throw new BadRequestException(`Unsupported ticket category. Use one of: ${ticketCategories.join(', ')}.`);
    }
    const ticket = await this.prisma.supportTicket.create({
      data: {
        subject: input.subject.trim(),
        description: input.description.trim(),
        category,
        customerId: userId,
        workspaceId: input.workspaceId ?? null,
      },
    });
    await this.prisma.ticketMessage.create({
      data: { ticketId: ticket.id, authorId: userId, body: input.description.trim() },
    });
    void auditEvent(this.prisma, userId, 'TICKET_CREATED', 'SupportTicket', ticket.id, { subject: ticket.subject, customer: true });
    return this.getMine(userId, ticket.id);
  }

  async listMine(userId: string, page = 1) {
    const skip = (Math.max(1, page) - 1) * PAGE_SIZE;
    const [total, items] = await Promise.all([
      this.prisma.supportTicket.count({ where: { customerId: userId } }),
      this.prisma.supportTicket.findMany({
        where: { customerId: userId },
        skip,
        take: PAGE_SIZE,
        orderBy: { createdAt: 'desc' },
        include: {
          assignee: { select: { name: true, email: true } },
          _count: { select: { messages: true } },
        },
      }),
    ]);
    return {
      items: items.map((t) => ({ ...t, ticketRef: `FF-${String(t.ticketNumber).padStart(5, '0')}` })),
      page, pageSize: PAGE_SIZE, total, totalPages: Math.ceil(total / PAGE_SIZE),
    };
  }

  async getMine(userId: string, id: string) {
    const ticket = await this.prisma.supportTicket.findFirst({
      where: { id, customerId: userId },
      include: {
        assignee: { select: { name: true, email: true } },
        messages: {
          where: { isInternal: false },
          orderBy: { createdAt: 'asc' },
          include: { author: { select: { id: true, name: true, email: true, platformRole: true } } },
        },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    return { ...ticket, ticketRef: `FF-${String(ticket.ticketNumber).padStart(5, '0')}` };
  }

  async reply(userId: string, ticketId: string, body: string) {
    const ticket = await this.prisma.supportTicket.findFirst({ where: { id: ticketId, customerId: userId } });
    if (!ticket) throw new NotFoundException('Ticket not found.');
    if (['RESOLVED', 'CLOSED'].includes(ticket.status)) {
      throw new BadRequestException('This ticket is closed. Open a new ticket if you still need help.');
    }
    const message = await this.prisma.ticketMessage.create({
      data: { ticketId, authorId: userId, body: body.trim() },
      include: { author: { select: { id: true, name: true, email: true, platformRole: true } } },
    });
    if (ticket.status === 'WAITING_FOR_CUSTOMER' || ticket.status === 'OPEN') {
      await this.prisma.supportTicket.update({ where: { id: ticketId }, data: { status: 'IN_PROGRESS' } });
    }
    void auditEvent(this.prisma, userId, 'TICKET_MESSAGE_ADDED', 'SupportTicket', ticketId, { customer: true });
    return message;
  }
}
