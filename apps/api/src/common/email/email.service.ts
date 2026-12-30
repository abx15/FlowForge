import { Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
};

/**
 * Transactional email delivery through SMTP only.
 * Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and EMAIL_FROM.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: ReturnType<typeof nodemailer.createTransport> | null = null;
  private transporterChecked = false;

  private get smtpConfigured() {
    return Boolean(
      process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS &&
      process.env.EMAIL_FROM,
    );
  }

  private get fromAddress() {
    return process.env.EMAIL_FROM ?? process.env.SMTP_USER ?? 'FlowForge <no-reply@flowforge.local>';
  }

  private getTransporter() {
    if (this.transporterChecked) return this.transporter;
    this.transporterChecked = true;

    if (!this.smtpConfigured) return null;

    const port = Number(process.env.SMTP_PORT ?? 465);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      this.logger.error('SMTP_PORT must be a valid TCP port.');
      return null;
    }

    this.transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });

    return this.transporter;
  }

  async send(message: EmailMessage): Promise<boolean> {
    const transporter = this.getTransporter();

    if (!transporter) {
      this.logger.error(
        'SMTP is not configured or SMTP_PORT is invalid. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and EMAIL_FROM.',
      );
      return false;
    }

    try {
      await transporter.sendMail({
        from: this.fromAddress,
        to: message.to,
        subject: message.subject,
        html: message.html,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `SMTP email delivery failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    }
  }
}
