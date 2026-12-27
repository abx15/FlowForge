import { Injectable, Logger } from '@nestjs/common';
import nodemailer from 'nodemailer';

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
};

/**
 * Transactional email delivery.
 *
 * Transport priority:
 *  1. SMTP (SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS) — e.g. Gmail with an app password.
 *  2. Resend HTTP API (RESEND_API_KEY + EMAIL_FROM) — legacy fallback.
 *  3. No transport configured: logs a warning in production, no-ops elsewhere.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: ReturnType<typeof nodemailer.createTransport> | null = null;
  private transporterChecked = false;

  private get smtpConfigured() {
    return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  }

  private get resendConfigured() {
    return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  }

  private get fromAddress() {
    return process.env.EMAIL_FROM ?? process.env.SMTP_USER ?? 'FlowForge <no-reply@flowforge.local>';
  }

  private getTransporter() {
    if (this.transporterChecked) return this.transporter;
    this.transporterChecked = true;
    if (!this.smtpConfigured) return null;
    const port = Number(process.env.SMTP_PORT ?? 465);
    this.transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      // Without these, a hung SMTP connection (e.g. a blocked outbound port)
      // stalls the calling request until the upstream proxy times out.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    return this.transporter;
  }

  async send(message: EmailMessage): Promise<boolean> {
    const transporter = this.getTransporter();
    if (transporter) {
      try {
        await transporter.sendMail({ from: this.fromAddress, to: message.to, subject: message.subject, html: message.html });
        return true;
      } catch (error) {
        this.logger.error(`SMTP email delivery failed for ${message.to}: ${error instanceof Error ? error.message : String(error)}`);
        return false;
      }
    }
    if (this.resendConfigured) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: this.fromAddress, to: [message.to], subject: message.subject, html: message.html }),
        });
        if (!response.ok) {
          this.logger.error(`Resend email delivery failed: ${response.status} ${(await response.text()).slice(0, 300)}`);
          return false;
        }
        return true;
      } catch (error) {
        this.logger.error(`Resend email delivery error: ${error instanceof Error ? error.message : String(error)}`);
        return false;
      }
    }
    if (process.env.NODE_ENV === 'production') {
      this.logger.warn('Email delivery is not configured; set SMTP_HOST/SMTP_USER/SMTP_PASS or RESEND_API_KEY and EMAIL_FROM.');
    }
    return false;
  }
}
