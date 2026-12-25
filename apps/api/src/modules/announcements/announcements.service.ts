import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';

@Injectable()
export class AnnouncementsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Active announcements visible to signed-in workspace users. */
  listActive() {
    return this.prisma.announcement.findMany({
      where: { active: true, publishedAt: { lte: new Date() } },
      orderBy: { publishedAt: 'desc' },
      take: 20,
      select: { id: true, title: true, body: true, severity: true, publishedAt: true },
    });
  }
}
