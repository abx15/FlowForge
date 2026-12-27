import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.module';
import { EmailService } from '../../common/email/email.service';

type ContactInput = {
  name: string;
  email: string;
  subject: string;
  category: string;
  message: string;
};

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

@Injectable()
export class ContactService {
  constructor(private readonly prisma: PrismaService, private readonly email: EmailService) {}

  private async deliver(to: string, subject: string, html: string, inquiryId: string, skipped = false) {
    const log = await this.prisma.emailDeliveryLog.create({
      data: {
        to,
        subject,
        relatedEntityType: 'ContactInquiry',
        relatedEntityId: inquiryId,
        status: skipped ? 'SKIPPED' : 'QUEUED',
      },
    });
    if (skipped) return log;

    let lastError = 'Email transport is not configured or delivery failed.';
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const sent = await this.email.send({ to, subject, html });
        if (sent) {
          return this.prisma.emailDeliveryLog.update({
            where: { id: log.id },
            data: { status: 'SENT', attempts: attempt, sentAt: new Date(), lastError: null },
          });
        }
      } catch (error) {
        lastError = error instanceof Error ? error.message : 'Unknown email delivery error.';
      }
    }
    return this.prisma.emailDeliveryLog.update({
      where: { id: log.id },
      data: { status: 'FAILED', attempts: 3, lastError: lastError.slice(0, 500) },
    });
  }

  async create(input: ContactInput) {
    const inquiry = await this.prisma.contactInquiry.create({
      data: {
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        subject: input.subject.trim(),
        category: input.category,
        message: input.message.trim(),
      },
    });

    const name = escapeHtml(inquiry.name);
    const email = escapeHtml(inquiry.email);
    const subject = escapeHtml(inquiry.subject);
    const message = escapeHtml(inquiry.message).replace(/\r?\n/g, '<br />');
    const reference = `FF-CONTACT-${inquiry.id.slice(-8).toUpperCase()}`;

    const inbox = process.env.CONTACT_INBOX_EMAIL?.trim();
    if (inbox) {
      await this.deliver(
        inbox,
        `[${reference}] ${inquiry.category}: ${inquiry.subject}`,
        `<h2>New FlowForge contact inquiry</h2><p><b>Reference:</b> ${reference}</p><p><b>Name:</b> ${name}</p><p><b>Email:</b> ${email}</p><p><b>Category:</b> ${escapeHtml(inquiry.category)}</p><p><b>Subject:</b> ${subject}</p><p>${message}</p>`,
        inquiry.id,
      );
    } else {
      await this.deliver('', `[${reference}] Admin inbox not configured`, '', inquiry.id, true);
    }

    await this.deliver(
      inquiry.email,
      `We received your FlowForge message — ${reference}`,
      `<h2>Thanks for contacting FlowForge, ${name}.</h2><p>We received your message and will review it.</p><p><b>Reference:</b> ${reference}</p><p><b>Subject:</b> ${subject}</p>`,
      inquiry.id,
    );

    return { success: true, reference, message: 'Your message has been received.' };
  }
}
