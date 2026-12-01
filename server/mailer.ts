/**
 * Email delivery for verification and password-reset links.
 *
 * Two providers are supported, in order of preference:
 *   - RESEND_API_KEY (HTTPS, easiest on small VMs)
 *   - SMTP_URL or SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS (nodemailer)
 *
 * When neither is configured the link is logged server-side. Development mode
 * may also return the link directly to the caller so the flow is testable
 * without an inbox. Production never returns the token to the browser.
 */

import nodemailer, { type Transporter } from 'nodemailer';

export interface MailConfig {
  from: string;
  resendApiKey: string | null;
  smtpUrl: string | null;
  smtpHost: string | null;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string | null;
  smtpPass: string | null;
}

export interface MailDelivery {
  delivered: boolean;
  provider: 'resend' | 'smtp' | 'none';
  previewUrl?: string;
  error?: string;
}

function env(name: string): string {
  return (process.env[name] || '').trim();
}

export function readMailConfig(): MailConfig {
  const smtpPortRaw = Number(env('SMTP_PORT'));
  const smtpPort = Number.isFinite(smtpPortRaw) && smtpPortRaw > 0 ? smtpPortRaw : 587;
  const smtpSecure =
    env('SMTP_SECURE') === '1' ||
    env('SMTP_SECURE').toLowerCase() === 'true' ||
    smtpPort === 465;
  return {
    from: env('MAIL_FROM') || 'NTNU Campus <no-reply@ntnucampus.local>',
    resendApiKey: env('RESEND_API_KEY') || null,
    smtpUrl: env('SMTP_URL') || null,
    smtpHost: env('SMTP_HOST') || null,
    smtpPort,
    smtpSecure,
    smtpUser: env('SMTP_USER') || null,
    smtpPass: env('SMTP_PASS') || null,
  };
}

export function isMailConfigured(config: MailConfig): boolean {
  return Boolean(config.resendApiKey || config.smtpUrl || config.smtpHost);
}

export class Mailer {
  private transporter: Transporter | null = null;

  constructor(
    private readonly mailConfig: MailConfig,
    private log: (message: string) => void = console.log,
  ) {}

  get config(): MailConfig {
    return this.mailConfig;
  }

  private getTransporter(): Transporter {
    if (this.transporter) return this.transporter;
    if (this.mailConfig.smtpUrl) {
      this.transporter = nodemailer.createTransport(this.mailConfig.smtpUrl);
    } else if (this.mailConfig.smtpHost) {
      this.transporter = nodemailer.createTransport({
        host: this.mailConfig.smtpHost,
        port: this.mailConfig.smtpPort,
        secure: this.mailConfig.smtpSecure,
        auth:
          this.mailConfig.smtpUser && this.mailConfig.smtpPass
            ? { user: this.mailConfig.smtpUser, pass: this.mailConfig.smtpPass }
            : undefined,
      });
    } else {
      throw new Error('No SMTP transport is configured.');
    }
    return this.transporter;
  }

  async send(opts: {
    to: string;
    subject: string;
    text: string;
    html: string;
    previewUrl?: string;
  }): Promise<MailDelivery> {
    if (!isMailConfigured(this.config)) {
      this.log(`[mail] delivery disabled; link for ${opts.to}: ${opts.previewUrl ?? '(none)'}`);
      return { delivered: false, provider: 'none', previewUrl: opts.previewUrl };
    }

    try {
      if (this.mailConfig.resendApiKey) {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.mailConfig.resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: this.mailConfig.from,
            to: [opts.to],
            subject: opts.subject,
            text: opts.text,
            html: opts.html,
          }),
        });
        if (!res.ok) {
          const detail = (await res.text()).slice(0, 300);
          throw new Error(`Resend HTTP ${res.status}: ${detail}`);
        }
        return { delivered: true, provider: 'resend' };
      }

      await this.getTransporter().sendMail({
        from: this.mailConfig.from,
        to: opts.to,
        subject: opts.subject,
        text: opts.text,
        html: opts.html,
      });
      return { delivered: true, provider: 'smtp' };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown mail error';
      this.log(`[mail] could not deliver to ${opts.to}: ${message}`);
      return {
        delivered: false,
        provider: this.mailConfig.resendApiKey ? 'resend' : 'smtp',
        previewUrl: opts.previewUrl,
        error: message,
      };
    }
  }
}

export function verificationEmail(link: string, displayName: string): {
  subject: string;
  text: string;
  html: string;
} {
  return {
    subject: 'Verify your NTNU Ålesund campus account',
    text: `Hei ${displayName}!\n\nVerify your email address to unlock admin tools and account recovery:\n${link}\n\nThe link expires in one hour. If you did not create an account, ignore this message.`,
    html: `<p>Hei ${escapeHtml(displayName)}!</p><p>Verify your email address to unlock admin tools and account recovery:</p><p><a href="${escapeHtml(link)}">Verify my campus account</a></p><p>The link expires in one hour. If you did not create an account, ignore this message.</p>`,
  };
}

export function resetEmail(link: string, displayName: string): {
  subject: string;
  text: string;
  html: string;
} {
  return {
    subject: 'Reset your NTNU Ålesund campus password',
    text: `Hei ${displayName}!\n\nChoose a new password here:\n${link}\n\nThe link expires in 30 minutes and can be used once. If you did not ask for a reset, ignore this message.`,
    html: `<p>Hei ${escapeHtml(displayName)}!</p><p>Choose a new password here:</p><p><a href="${escapeHtml(link)}">Reset my password</a></p><p>The link expires in 30 minutes and can be used once. If you did not ask for a reset, ignore this message.</p>`,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
